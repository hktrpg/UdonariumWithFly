import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';

import { EventSystem, Network } from '@udonarium/core/system';
import { GameTable } from '@udonarium/game-table';
import { PeerCursor } from '@udonarium/peer-cursor';
import { TableSelecter } from '@udonarium/table-selecter';
import { fetchStreetscapeCatalog } from '@udonarium/streetscape/catalog-source';
import { isStreetscapeAbort, streetscapeErrorI18nKey } from '@udonarium/streetscape/errors';
import {
  downloadStreetscapePack,
  streetscapePackDownloadName,
} from '@udonarium/streetscape/export-pack';
import {
  appendStreetscapeFacadesToTable,
  appendStreetscapeModelsToTable,
  generateStreetscape,
  registerBuiltinStreetscapeSources,
  StreetscapeProgress,
} from '@udonarium/streetscape/orchestrator';
import { countOpen3dhkSheetBuildings, OPEN3DHK_MAX_FEATURES_CAP } from '@udonarium/streetscape/open3dhk-source';
import { StreetscapePackV1 } from '@udonarium/streetscape/pack-schema';
import {
  loadPlateauCities,
  pickPlateauBldgFile,
  searchPlateauCityGml,
  suggestPlateauCities,
} from '@udonarium/streetscape/plateau-catalog';
import { resolveStreetscapeSource } from '@udonarium/streetscape/registry';
import { StreetscapeQuery } from '@udonarium/streetscape/source';
import {
  STREETSCAPE_COUNTRIES,
  StreetscapeCountryId,
  normalizeStreetscapeCountry,
} from '@udonarium/streetscape/streetscape-country';
import {
  loadStreetSheetIndex,
  looksLikeOpen3dhkSheetId,
  resolveStreetToSheet,
  suggestStreetSheets,
  StreetSheetSuggestion,
} from '@udonarium/streetscape/street-sheet-index';
import {
  getStreetscapeUiSession,
  setStreetscapeUiSession,
} from '@udonarium/streetscape/streetscape-ui-session';
import { packagePathOf } from '@udonarium/terrain-model/model-package-files';
import { ConfirmationComponent, ConfirmationType } from 'component/confirmation/confirmation.component';
import { I18nService } from 'service/i18n.service';
import { ModalService } from 'service/modal.service';
import { PanelService } from 'service/panel.service';
import { StreetscapeJobService } from 'service/streetscape-job.service';
import { TableFloorCropService } from 'service/table-floor-crop.service';

type StreetscapeSuggestItem = {
  label: string;
  code: string;
  streetValue: string;
};
@Component({
  selector: 'streetscape-import',
  templateUrl: './streetscape-import.component.html',
  styleUrls: ['../shared/settings-ui.css', './streetscape-import.component.css'],
  standalone: false,
})
export class StreetscapeImportComponent implements OnInit, OnDestroy {
  readonly streetscapeCountries = STREETSCAPE_COUNTRIES;
  streetscapeCountry: StreetscapeCountryId = 'hk';
  streetscapeStreet = '';
  streetscapeStreetSuggestions: StreetscapeSuggestItem[] = [];
  streetscapeAttribution = '';
  /** Soft UX threshold — above this, show a lag / memory warning (not a hard cap). */
  static readonly MAX_FEATURES_WARN = 10;
  /** Buildings to keep on first create (≥1). */
  streetscapeMaxFeatures = 4;
  /** Buildings to append on each「新增模型」click. */
  streetscapeAddCount = 4;
  /** After create: sheet context for incremental model adds. */
  streetscapeActive: {
    country: StreetscapeCountryId;
    tableId: string;
    sheet: string;
    title?: string;
    street?: string;
    worldExtent: { minX: number; maxX: number; minZ: number; maxZ: number };
    placedBuildingIds: string[];
    plateau?: {
      cityCode: string;
      cityName: string;
      meshCode: string;
      gmlUrl: string;
    };
  } | null = null;

  get streetscapeBusy(): boolean {
    return this.job.busy;
  }

  get streetscapeStatus(): string {
    return this.job.status;
  }
  set streetscapeStatus(value: string) {
    this.job.setStatus(value || '');
  }

  get streetscapeMaxFeaturesWarn(): boolean {
    const n = Number(this.streetscapeMaxFeatures);
    return Number.isFinite(n) && n > StreetscapeImportComponent.MAX_FEATURES_WARN;
  }

  get streetscapeAddCountWarn(): boolean {
    const n = Number(this.streetscapeAddCount);
    return Number.isFinite(n) && n > StreetscapeImportComponent.MAX_FEATURES_WARN;
  }
  /** After gray create: pending textured facade download for the same building ids. */
  streetscapeDeferred: {
    tableId: string;
    sheet: string;
    title?: string;
    street?: string;
    maxFeatures: number;
    buildingIds: string[];
    estimatedFacadeBytes: number;
    worldExtent: { minX: number; maxX: number; minZ: number; maxZ: number } | null;
  } | null = null;
  /** Last successful Open3Dhk/file pack members — save pack. */
  streetscapeExport: {
    pack: StreetscapePackV1;
    files: File[];
    fileName: string;
  } | null = null;
  /** Hard cap on models per create/add batch (see OPEN3DHK_MAX_FEATURES_CAP). */
  readonly streetscapeModelCap = OPEN3DHK_MAX_FEATURES_CAP;
  private unsubJob: (() => void) | null = null;
  private streetscapeProgressPersistAt = 0;

  get viewTable(): GameTable {
    return TableSelecter.instance.viewTable;
  }

  get canActivate(): boolean {
    return !!PeerCursor.myCursor?.isGMMode && !this.GuestMode();
  }

  get streetscapeCanDeferFacades(): boolean {
    const table = this.viewTable;
    return !!this.streetscapeDeferred
      && !!table
      && this.streetscapeDeferred.tableId === table.identifier
      && this.streetscapeDeferred.buildingIds.length > 0;
  }

  get streetscapeCanExportPack(): boolean {
    return !!this.streetscapeExport?.files?.length && !this.streetscapeBusy;
  }

  get streetscapeCanAddModels(): boolean {
    const table = this.viewTable;
    const active = this.streetscapeActive;
    return !!active
      && !!table
      && active.tableId === table.identifier
      && !!active.sheet
      && !!active.worldExtent;
  }

  constructor(
    private changeDetector: ChangeDetectorRef,
    private modalService: ModalService,
    private panelService: PanelService,
    private i18n: I18nService,
    private job: StreetscapeJobService,
    private floorCrop: TableFloorCropService,
  ) {}

  GuestMode() {
    return Network.GuestMode();
  }

  ngOnInit() {
    Promise.resolve().then(() => this.refreshPanelTitle());
    registerBuiltinStreetscapeSources();
    this.restoreStreetscapeUiSession();
    this.panelService.beforeClose = () => this.onPanelBeforeClose();
    this.unsubJob = this.job.subscribe(() => this.changeDetector.markForCheck());
    // Panel is open — progress shows inline; hide bubble until minimized/closed.
    if (this.job.busy) this.job.hideHudForPanel();
    else this.job.dismissHud();
    EventSystem.register(this)
      .on('SELECT_GAME_TABLE', () => this.changeDetector.markForCheck())
      .on('CHANGE_GM_MODE', () => this.changeDetector.markForCheck())
      .on('LOCALE_CHANGED', () => this.refreshPanelTitle());
  }

  ngOnDestroy() {
    this.panelService.beforeClose = null;
    // Do not abort in-flight work — HUD / reopen continues the job.
    if (this.job.busy) this.job.pinHud();
    this.persistStreetscapeUiSession();
    this.unsubJob?.();
    this.unsubJob = null;
    EventSystem.unregister(this);
  }

  /** Busy close → minimize + HUD (do not destroy / abort). */
  private onPanelBeforeClose(): boolean {
    if (!this.job.busy) return true;
    this.panelService.minimizeIfExpanded();
    this.job.pinHud();
    return false;
  }

  /** Panel close destroys this component — keep download info for reopen. */
  get streetscapeIsJapan(): boolean {
    return this.streetscapeCountry === 'jp';
  }

  get streetscapeShowLandsdCredit(): boolean {
    return !this.streetscapeIsJapan;
  }

  onStreetscapeCountryChange() {
    this.abortStreetscapeWork();
    this.streetscapeCountry = normalizeStreetscapeCountry(this.streetscapeCountry);
    this.streetscapeStreetSuggestions = [];
    this.streetscapeActive = null;
    this.streetscapeDeferred = null;
    this.persistStreetscapeUiSession();
    this.changeDetector.markForCheck();
  }

  private abortStreetscapeWork(): void {
    this.job.cancel();
  }

  private beginStreetscapeAbort(): AbortSignal {
    return this.job.begin();
  }

  private persistStreetscapeUiSession() {
    setStreetscapeUiSession({
      status: this.streetscapeStatus,
      attribution: this.streetscapeAttribution,
      street: this.streetscapeStreet,
      country: this.streetscapeCountry,
      maxFeatures: this.streetscapeMaxFeatures,
      addModelCount: this.streetscapeAddCount,
      active: this.streetscapeActive,
      deferred: this.streetscapeDeferred,
      exportPack: this.streetscapeExport,
    });
  }

  private restoreStreetscapeUiSession() {
    const s = getStreetscapeUiSession();
    if (!this.job.busy) this.job.setStatus(s.status);
    this.streetscapeAttribution = s.attribution;
    this.streetscapeStreet = s.street;
    this.streetscapeCountry = normalizeStreetscapeCountry(s.country);
    this.streetscapeMaxFeatures = s.maxFeatures;
    this.streetscapeAddCount = s.addModelCount;
    this.streetscapeActive = s.active;
    this.streetscapeDeferred = s.deferred;
    this.streetscapeExport = s.exportPack;
  }

  private refreshPanelTitle() {
    this.panelService.title = this.i18n.t('streetscape.title');
  }

  async onStreetscapePack(ev: Event) {
    if (!this.canActivate || this.streetscapeBusy) return;
    const input = ev.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (!files.length) return;
    await this.runStreetscape({ type: 'file', files });
  }

  async createStreetscapeFromStreet() {
    if (!this.canActivate || this.streetscapeBusy) return;
    const q = this.streetscapeStreet.trim();
    if (!q) return;
    const signal = this.beginStreetscapeAbort();
    try {
      await this.resolveStreetImport(q, signal, this.viewTable);
    } finally { this.job.finish(signal); }
  }

  private async resolveStreetImport(q: string, signal: AbortSignal, table: GameTable) {
    if (this.streetscapeCountry === 'jp') {
      await this.createStreetscapeFromJapan(q, signal, table);
      return;
    }

    if (looksLikeOpen3dhkSheetId(q)) {
      await this.startOpen3dhk({ sheet: q }, signal, table);
      return;
    }

    let hit: StreetSheetSuggestion | null = null;
    try {
      const index = await loadStreetSheetIndex();
      hit = resolveStreetToSheet(index, q);
    } catch {
      hit = null;
    }
    if (!this.job.owns(signal) || this.viewTable !== table) return;
    if (!hit?.sheet) {
      await this.modalService.open(ConfirmationComponent, {
        title: this.i18n.t('streetscape.errorTitle'),
        text: this.i18n.t('streetscape.error.noStreetMatch'),
        type: ConfirmationType.OK,
        materialIcon: 'error',
      });
      return;
    }

    const ok = await this.modalService.open(ConfirmationComponent, {
      title: this.i18n.t('streetscape.confirmSheetTitle'),
      text: this.i18n.t('streetscape.confirmSheetCode', {
        name: hit.label,
        sheet: hit.sheet,
      }),
      type: ConfirmationType.OK_CANCEL,
      materialIcon: 'map',
      okLabel: this.i18n.t('streetscape.confirmSheetOk'),
      cancelLabel: this.i18n.t('streetscape.confirmCancel'),
    });
    if (!ok || !this.job.owns(signal) || this.viewTable !== table) return;

    this.streetscapeStreetSuggestions = [];
    await this.startOpen3dhk({
      sheet: hit.sheet,
      street: hit.zh || hit.en || q,
      title: hit.label,
    }, signal, table);
  }

  private async createStreetscapeFromJapan(q: string, signal: AbortSignal, table: GameTable) {
    let hits;
    try {
      hits = await searchPlateauCityGml(q);
    } catch {
      if (!this.job.owns(signal) || this.viewTable !== table) return;
      await this.modalService.open(ConfirmationComponent, {
        title: this.i18n.t('streetscape.errorTitle'),
        text: this.i18n.t('streetscape.error.noStreetMatchJp'),
        type: ConfirmationType.OK,
        materialIcon: 'error',
      });
      return;
    }
    if (!this.job.owns(signal) || this.viewTable !== table) return;
    const hintCode = this.streetscapeStreetSuggestions.find(s => s.streetValue === q)?.code || '';
    const hit = (hintCode && hits.find(h => h.cityCode === hintCode))
      || hits.find(h => h.cityName && (q.includes(h.cityName) || h.cityName.includes(q)))
      || hits[0];
    const file = pickPlateauBldgFile(hit.files);
    const defaultCount = Math.max(1, Math.floor(Number(this.streetscapeMaxFeatures) || 4));
    const ok = await this.modalService.open(ConfirmationComponent, {
      title: this.i18n.t('streetscape.confirmSheetTitle'),
      text: this.i18n.t('streetscape.confirmPlateauMesh', {
        name: hit.cityName || q,
        sheet: file.code,
      }),
      warn: this.i18n.t('streetscape.maxFeaturesWarn'),
      warnWhenInputAbove: 10,
      help: this.i18n.t('streetscape.confirmPreviewAddLater'),
      hasInput: true,
      inputLabel: this.i18n.t('streetscape.modelCount'),
      inputValue: String(defaultCount),
      type: ConfirmationType.OK_CANCEL,
      materialIcon: 'map',
      okLabel: this.i18n.t('streetscape.confirmSheetOk'),
      cancelLabel: this.i18n.t('streetscape.confirmCancel'),
    });
    if (!ok || !this.job.owns(signal) || this.viewTable !== table) return;

    this.streetscapeStreetSuggestions = [];
    const max = Math.max(1, Math.floor(Number(ok) || defaultCount));
    this.streetscapeMaxFeatures = max;
    await this.runStreetscape({
      type: 'plateau',
      street: q,
      title: `PLATEAU ${hit.cityName}`,
      cityCode: hit.cityCode,
      cityName: hit.cityName,
      meshCode: file.code,
      gmlUrl: file.url,
      maxFeatures: max,
    }, {
      country: 'jp',
      plateau: {
        cityCode: hit.cityCode,
        cityName: hit.cityName,
        meshCode: file.code,
        gmlUrl: file.url,
      },
    }, signal);
  }

  async onStreetscapeStreetInput() {
    const q = this.streetscapeStreet.trim();
    if (!q || q.length < 1) {
      this.streetscapeStreetSuggestions = [];
      this.changeDetector.markForCheck();
      return;
    }
    if (this.streetscapeCountry === 'jp') {
      try {
        const cities = await loadPlateauCities();
        this.streetscapeStreetSuggestions = suggestPlateauCities(cities, q, 10).map(s => ({
          label: s.label,
          code: s.cityCode,
          streetValue: s.city,
        }));
      } catch {
        this.streetscapeStreetSuggestions = [];
      }
      this.changeDetector.markForCheck();
      return;
    }
    if (looksLikeOpen3dhkSheetId(q)) {
      this.streetscapeStreetSuggestions = [];
      this.changeDetector.markForCheck();
      return;
    }
    try {
      const index = await loadStreetSheetIndex();
      this.streetscapeStreetSuggestions = suggestStreetSheets(index, q, 10).map(s => ({
        label: s.label,
        code: s.sheet,
        streetValue: s.zh || s.en || s.sheet,
      }));
    } catch {
      this.streetscapeStreetSuggestions = [];
    }
    this.changeDetector.markForCheck();
  }

  pickStreetscapeSuggestion(s: StreetscapeSuggestItem) {
    this.streetscapeStreet = s.streetValue || s.label;
    this.streetscapeStreetSuggestions = [];
    this.changeDetector.markForCheck();
  }

  async saveStreetscapePack() {
    if (!this.canActivate || !this.streetscapeExport?.files?.length) return;
    const { pack, files, fileName } = this.streetscapeExport;
    const signal = this.job.begin();
    this.streetscapeStatus = this.i18n.t('streetscape.savingPack');
    this.changeDetector.markForCheck();
    try {
      await downloadStreetscapePack(pack, files, fileName);
      if (!this.job.owns(signal)) return;
      this.job.finish(signal, this.i18n.t('streetscape.savedPack'));
    } catch (err) {
      if (!this.job.owns(signal)) return;
      this.job.finish(signal, '');
      await this.modalService.open(ConfirmationComponent, {
        title: this.i18n.t('streetscape.errorTitle'),
        text: this.i18n.t(streetscapeErrorI18nKey(err)),
        type: ConfirmationType.OK,
        materialIcon: 'error',
      });
    } finally {
      if (!signal.aborted) this.persistStreetscapeUiSession();
      this.changeDetector.markForCheck();
    }
  }

  async downloadDeferredFacades() {
    if (!this.canActivate || this.streetscapeBusy || !this.streetscapeCanDeferFacades) return;
    const deferred = this.streetscapeDeferred!;
    const table = this.viewTable;
    if (!table || table.identifier !== deferred.tableId) return;

    const signal = this.beginStreetscapeAbort();
    try {
      const n = deferred.buildingIds.length || deferred.maxFeatures;
      const ok = await this.modalService.open(ConfirmationComponent, {
        title: this.i18n.t('streetscape.confirmTitle'),
        text: this.i18n.t('streetscape.confirmDeferredFacades', {
          buildings: String(n),
        }),
        type: ConfirmationType.OK_CANCEL,
        materialIcon: 'location_city',
        okLabel: this.i18n.t('streetscape.confirmDownload'),
        cancelLabel: this.i18n.t('streetscape.confirmCancel'),
      });
      if (!ok || !this.job.owns(signal) || this.viewTable !== table) { this.job.finish(signal); return; }
      this.streetscapeStatus = this.i18n.t('streetscape.busyTextured');
      this.changeDetector.markForCheck();
      registerBuiltinStreetscapeSources();
      let worldExtent = deferred.worldExtent;
      if (!worldExtent) {
        // Older saved packs lack open3dhk.worldExtent — probe terrain AABB first.
        this.streetscapeStatus = this.i18n.t('streetscape.progressIndex');
        this.changeDetector.detectChanges();
        const floorQuery: StreetscapeQuery = {
          type: 'open3dhk',
          sheet: deferred.sheet,
          format: 'GLTF0',
          maxFeatures: 1,
          useRange: true,
          rangeMode: 'floorOnly',
        };
        const floorLoad = await resolveStreetscapeSource(floorQuery).resolve(floorQuery, signal, (p) => {
          this.applyStreetscapeSourceProgress(signal, p);
        });
        signal.throwIfAborted();
        worldExtent = floorLoad.worldExtent || null;
        if (!worldExtent) throw new Error('STREETSCAPE_NO_FLOOR');
        deferred.worldExtent = worldExtent;
      }
      this.streetscapeStatus = this.i18n.t('streetscape.busyTextured');
      this.changeDetector.detectChanges();
      const query: StreetscapeQuery = {
        type: 'open3dhk',
        sheet: deferred.sheet,
        street: deferred.street,
        format: 'GLTF',
        maxFeatures: deferred.buildingIds.length || deferred.maxFeatures,
        useRange: true,
        rangeMode: 'buildings',
        buildingIds: deferred.buildingIds.slice(),
        reuseWorldExtent: worldExtent,
      };
      const source = resolveStreetscapeSource(query);
      const load = await source.resolve(query, signal, (p) => {
        this.applyStreetscapeSourceProgress(signal, p);
      });
      signal.throwIfAborted();
      const result = await appendStreetscapeFacadesToTable(table, load, {
        onProgress: (p) => this.applyStreetscapeBakeProgress(signal, p),
        signal,
      });
      signal.throwIfAborted();
      this.streetscapeAttribution = result.attribution;
      this.streetscapeDeferred = null;
      this.rememberStreetscapeExport(result.pack, result.exportFiles);
      const warn = result.warnings.filter(Boolean).slice(0, 4).join('; ');
      this.job.finish(signal, warn
        ? this.i18n.t('streetscape.warnings', { detail: warn })
        : this.i18n.t('streetscape.doneFacades'));
    } catch (err) {
      if (!this.job.owns(signal) || isStreetscapeAbort(err)) {
        this.job.fail(signal);
        return;
      }
      this.job.finish(signal, '');
      await this.modalService.open(ConfirmationComponent, {
        title: this.i18n.t('streetscape.errorTitle'),
        text: this.i18n.t(streetscapeErrorI18nKey(err)),
        type: ConfirmationType.OK,
        materialIcon: 'error',
      });
    } finally {
      if (!signal.aborted) this.persistStreetscapeUiSession();
      this.changeDetector.markForCheck();
    }
  }

  async addStreetscapeModels() {
    if (!this.canActivate || this.streetscapeBusy || !this.streetscapeCanAddModels) return;
    const active = this.streetscapeActive!;
    const table = this.viewTable;
    if (!table || table.identifier !== active.tableId) return;

    const count = Math.min(
      this.streetscapeModelCap,
      Math.max(1, Math.floor(Number(this.streetscapeAddCount) || 4)),
    );
    this.streetscapeAddCount = count;

    const signal = this.beginStreetscapeAbort();
    this.streetscapeStatus = this.i18n.t('streetscape.busyAddModels');
    this.changeDetector.markForCheck();
    try {
      registerBuiltinStreetscapeSources();
      const exclude = this.mergePlacedBuildingIds(active.placedBuildingIds);
      const query: StreetscapeQuery = active.country === 'jp' && active.plateau
        ? {
          type: 'plateau',
          street: active.street,
          title: active.title,
          cityCode: active.plateau.cityCode,
          cityName: active.plateau.cityName,
          meshCode: active.plateau.meshCode,
          gmlUrl: active.plateau.gmlUrl,
          maxFeatures: count,
          excludeBuildingIds: exclude,
        }
        : {
          type: 'open3dhk',
          sheet: active.sheet,
          street: active.street,
          format: 'GLTF0',
          maxFeatures: count,
          useRange: true,
          rangeMode: 'buildings',
          reuseWorldExtent: active.worldExtent,
          excludeBuildingIds: exclude,
        };
      const source = resolveStreetscapeSource(query);
      const load = await source.resolve(query, signal, (p) => {
        this.applyStreetscapeSourceProgress(signal, p);
      });
      signal.throwIfAborted();
      const result = await appendStreetscapeModelsToTable(table, load, {
        onProgress: (p) => this.applyStreetscapeBakeProgress(signal, p),
        signal,
      });
      signal.throwIfAborted();
      const newIds = (result.pack.features || []).map(f => f.id).filter(Boolean);
      const placed = this.mergePlacedBuildingIds([...exclude, ...newIds]);
      this.streetscapeActive = {
        ...active,
        placedBuildingIds: placed,
        worldExtent: result.worldExtent || active.worldExtent,
      };
      signal.throwIfAborted();
      this.streetscapeAttribution = result.attribution || this.streetscapeAttribution;
      this.rememberStreetscapeExport(result.pack, result.exportFiles);
      if (newIds.length && active.country === 'hk' && active.sheet) {
        const prev = this.streetscapeDeferred;
        const pendingIds = this.mergePlacedBuildingIds([
          ...(prev?.tableId === table.identifier ? prev.buildingIds : []),
          ...newIds,
        ]);
        this.streetscapeDeferred = {
          tableId: table.identifier,
          sheet: active.sheet,
          title: active.title,
          street: active.street,
          maxFeatures: pendingIds.length,
          buildingIds: pendingIds,
          estimatedFacadeBytes: 0,
          worldExtent: this.streetscapeActive.worldExtent,
        };
      }
      const warn = result.warnings.filter(w => w && !w.includes('already on map')).slice(0, 4).join('; ');
      this.job.finish(signal, warn
        ? this.i18n.t('streetscape.warnings', { detail: warn })
        : this.i18n.t('streetscape.doneAddModels', { count: String(newIds.length) }));
    } catch (err) {
      if (!this.job.owns(signal) || isStreetscapeAbort(err)) {
        this.job.fail(signal);
        return;
      }
      this.job.finish(signal, '');
      await this.modalService.open(ConfirmationComponent, {
        title: this.i18n.t('streetscape.errorTitle'),
        text: this.i18n.t(streetscapeErrorI18nKey(err)),
        type: ConfirmationType.OK,
        materialIcon: 'error',
      });
    } finally {
      if (!signal.aborted) this.persistStreetscapeUiSession();
      this.changeDetector.markForCheck();
    }
  }

  private mergePlacedBuildingIds(ids: string[]): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const raw of ids) {
      const id = String(raw || '').trim();
      if (!id) continue;
      const key = id.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(id);
    }
    return out;
  }

  private async confirmOpen3dhkDownload(opts: {
    sheet: string;
    title?: string;
    street?: string;
  }, signal: AbortSignal): Promise<number | false> {
    this.streetscapeStatus = this.i18n.t('streetscape.progressIndex');
    this.changeDetector.markForCheck();

    let buildingCount = 0;
    try {
      registerBuiltinStreetscapeSources();
      buildingCount = Math.max(0, await countOpen3dhkSheetBuildings(opts.sheet, {
        format: 'GLTF0',
        signal,
        onProgress: (p) => this.applyStreetscapeSourceProgress(signal, p),
      }));
      signal.throwIfAborted();
      if (buildingCount < 1) {
        this.job.finish(signal, '');
        await this.modalService.open(ConfirmationComponent, {
          title: this.i18n.t('streetscape.errorTitle'),
          text: this.i18n.t('streetscape.error.noFeature'),
          type: ConfirmationType.OK,
          materialIcon: 'error',
        });
        return false;
      }
    } catch (err) {
      if (!this.job.owns(signal) || isStreetscapeAbort(err)) {
        this.job.fail(signal);
        return false;
      }
      this.job.finish(signal, '');
      await this.modalService.open(ConfirmationComponent, {
        title: this.i18n.t('streetscape.errorTitle'),
        text: this.i18n.t(streetscapeErrorI18nKey(err)),
        type: ConfirmationType.OK,
        materialIcon: 'error',
      });
      return false;
    } finally {
      this.changeDetector.markForCheck();
    }

    const maxPick = Math.min(buildingCount, this.streetscapeModelCap);
    const remembered = Math.max(1, Math.floor(Number(this.streetscapeMaxFeatures) || 4));
    const defaultCount = Math.min(remembered, maxPick);

    const picked = await this.modalService.open(ConfirmationComponent, {
      title: this.i18n.t('streetscape.confirmPreviewTitle'),
      text: this.i18n.t('streetscape.confirmPreviewText', {
        sheet: opts.sheet,
        name: opts.title || opts.street || opts.sheet,
        total: String(buildingCount),
      }),
      warn: this.i18n.t('streetscape.maxFeaturesWarn'),
      warnWhenInputAbove: 10,
      help: this.i18n.t('streetscape.confirmPreviewAddLater'),
      hasInput: true,
      inputLabel: this.i18n.t('streetscape.modelCount'),
      inputValue: String(defaultCount),
      inputPlaceholder: `1–${maxPick}`,
      type: ConfirmationType.OK_CANCEL,
      materialIcon: 'map',
      okLabel: this.i18n.t('streetscape.confirmDownload'),
      cancelLabel: this.i18n.t('streetscape.confirmCancel'),
    });
    if (!this.job.owns(signal) || !picked) { this.job.finish(signal); return false; }

    const count = Math.max(1, Math.min(maxPick, Math.floor(Number(picked) || defaultCount)));
    this.streetscapeMaxFeatures = count;
    this.persistStreetscapeUiSession();
    return count;
  }

  private open3dhkQuery(
    base: { sheet?: string; street?: string },
    extra: Partial<Extract<StreetscapeQuery, { type: 'open3dhk' }>> = {},
  ): Extract<StreetscapeQuery, { type: 'open3dhk' }> {
    const max = Math.min(
      this.streetscapeModelCap,
      Math.max(1, Math.floor(Number(this.streetscapeMaxFeatures) || 4)),
    );
    this.streetscapeMaxFeatures = max;
    return {
      type: 'open3dhk',
      ...base,
      // Always gray shells + aerial map first; textured facades via deferred download.
      format: 'GLTF0',
      maxFeatures: max,
      useRange: true,
      rangeMode: 'all',
      ...extra,
    };
  }

  private async startOpen3dhk(base: { sheet?: string; street?: string; title?: string }, signal: AbortSignal, table: GameTable) {
    try {
      let query = this.open3dhkQuery({ sheet: base.sheet, street: base.street });

      // Resolve sheet id early when user typed a street name.
      if (!query.sheet && query.street) {
        try {
          if (looksLikeOpen3dhkSheetId(query.street)) {
            query = this.open3dhkQuery({ sheet: query.street.trim(), street: query.street });
            base = { ...base, sheet: query.sheet };
          } else {
            const catalog = await fetchStreetscapeCatalog();
            const want = query.street.toLowerCase();
            const matched = catalog.streets.find(s => {
              const street = (s.street || '').toLowerCase();
              const title = (s.title || '').toLowerCase();
              return street === want || title.includes(want) || street.includes(want);
            });
            if (matched?.sheet) {
              query = this.open3dhkQuery({ sheet: matched.sheet, street: matched.street || query.street });
              base = { ...base, sheet: matched.sheet, title: matched.title || base.title, street: matched.street };
            } else {
              const index = await loadStreetSheetIndex();
              const hit = resolveStreetToSheet(index, query.street);
              if (hit?.sheet) {
                query = this.open3dhkQuery({ sheet: hit.sheet, street: hit.zh || hit.en || query.street });
                base = { ...base, sheet: hit.sheet, title: base.title || hit.label, street: hit.zh || hit.en };
              }
            }
          }
        } catch {
          // fall through; resolve() will retry catalog / index
        }
      }

      if (!this.job.owns(signal) || this.viewTable !== table) return;
      if (!query.sheet) {
        await this.modalService.open(ConfirmationComponent, {
          title: this.i18n.t('streetscape.errorTitle'),
          text: this.i18n.t('streetscape.error.noStreetMatch'),
          type: ConfirmationType.OK,
          materialIcon: 'error',
        });
        return;
      }

      const count = await this.confirmOpen3dhkDownload({
        sheet: query.sheet,
        title: base.title,
        street: query.street,
      }, signal);
      if (!this.job.owns(signal) || this.viewTable !== table || !count) return;

      query = this.open3dhkQuery({ sheet: query.sheet, street: query.street });

      await this.runStreetscape(query, {
        country: 'hk',
        deferFacades: {
          sheet: query.sheet || '',
          title: base.title,
          street: query.street,
        },
      }, signal);
    } finally { this.job.finish(signal); }
  }

  private async runStreetscape(
    query: StreetscapeQuery,
    opts: {
      country?: StreetscapeCountryId;
      plateau?: {
        cityCode: string;
        cityName: string;
        meshCode: string;
        gmlUrl: string;
      };
      deferFacades?: {
        sheet: string;
        title?: string;
        street?: string;
      } | null;
    } = {},
    signal = this.beginStreetscapeAbort(),
  ) {
    this.streetscapeStatus = this.i18n.t(
      opts.country === 'jp' ? 'streetscape.busyJapan' : 'streetscape.busy',
    );
    this.streetscapeAttribution = '';
    this.streetscapeExport = null;
    this.changeDetector.markForCheck();
    try {
      const result = await generateStreetscape({
        query,
        signal,
        onProgress: (p: StreetscapeProgress) => this.applyStreetscapeBakeProgress(signal, p),
        onAfterFloor: async ({ table }) => {
          signal.throwIfAborted();
          this.streetscapeStatus = this.i18n.t('streetscape.progressFloorCrop');
          this.persistStreetscapeUiSession();
          this.changeDetector.markForCheck();
          // Map is on the table — crop edges with live preview before 3D models.
          await this.floorCrop.open(table, { allowSkip: true, signal });
          signal.throwIfAborted();
          this.streetscapeStatus = this.i18n.t('streetscape.busyAddModels');
          this.persistStreetscapeUiSession();
          this.changeDetector.markForCheck();
        },
      });
      // generateStreetscape already viewTableLocal's the new table.
      signal.throwIfAborted();
      this.streetscapeAttribution = result.attribution;
      this.rememberStreetscapeExport(result.pack, result.exportFiles);
      const buildingIds = (result.pack.features || []).map(f => f.id).filter(Boolean);
      const country: StreetscapeCountryId = opts.country
        || (query.type === 'plateau' ? 'jp' : 'hk');
      const meta = result.pack.open3dhk;
      const sheetFromId = /^open3dhk-(.+)$/i.exec(result.pack.id || '')?.[1]?.trim() || '';
      const sheet = opts.plateau?.meshCode
        || opts.deferFacades?.sheet
        || meta?.sheet
        || (query.type === 'open3dhk' ? (query.sheet || '') : '')
        || (query.type === 'plateau' ? (query.meshCode || '') : '')
        || sheetFromId;
      const worldExtent = result.worldExtent || meta?.worldExtent || null;
      if (worldExtent && sheet) {
        this.streetscapeActive = {
          country,
          tableId: result.table.identifier,
          sheet,
          title: opts.plateau?.cityName || opts.deferFacades?.title || result.pack.title,
          street: opts.plateau?.cityName || opts.deferFacades?.street,
          worldExtent,
          placedBuildingIds: buildingIds.slice(),
          plateau: opts.plateau,
        };
      } else {
        this.streetscapeActive = null;
      }
      const alreadyTextured = meta?.format === 'GLTF'
        || /GLTF textured/i.test(result.pack.attribution || '');
      const canDeferFacades = country === 'hk'
        && !!sheet
        && buildingIds.length > 0
        && !alreadyTextured
        && (!!opts.deferFacades?.sheet || !!meta?.sheet || !!sheetFromId);
      if (canDeferFacades) {
        this.streetscapeDeferred = {
          tableId: result.table.identifier,
          sheet,
          title: opts.deferFacades?.title || result.pack.title,
          street: opts.deferFacades?.street,
          maxFeatures: buildingIds.length,
          buildingIds,
          estimatedFacadeBytes: 0,
          worldExtent: worldExtent || null,
        };
      } else {
        this.streetscapeDeferred = null;
      }
      const warn = result.warnings.filter(Boolean).slice(0, 4).join('; ');
      this.job.finish(signal, warn
        ? this.i18n.t('streetscape.warnings', { detail: warn })
        : (this.streetscapeDeferred
          ? this.i18n.t('streetscape.doneMapOnly')
          : this.i18n.t('streetscape.done')));
    } catch (err) {
      if (!this.job.owns(signal) || isStreetscapeAbort(err)) {
        this.job.fail(signal);
        return;
      }
      this.job.finish(signal, '');
      await this.modalService.open(ConfirmationComponent, {
        title: this.i18n.t('streetscape.errorTitle'),
        text: this.i18n.t(streetscapeErrorI18nKey(err)),
        type: ConfirmationType.OK,
        materialIcon: 'error',
      });
    } finally {
      if (!signal.aborted) this.persistStreetscapeUiSession();
      this.changeDetector.markForCheck();
    }
  }

  private rememberStreetscapeExport(pack: StreetscapePackV1, exportFiles?: File[]) {
    if (!exportFiles?.length) return;
    const prev = this.streetscapeExport;
    const byPath = new Map<string, File>();
    if (prev?.files?.length) {
      for (const f of prev.files) {
        const p = packagePathOf(f) || f.name;
        if (p) byPath.set(p, f);
      }
    }
    for (const f of exportFiles) {
      const p = packagePathOf(f) || f.name;
      if (!p) continue;
      // Keep a larger floor.png when merging map-only then facades (placeholder is tiny).
      const existing = byPath.get(p);
      if (existing && p === 'floor.png' && existing.size > f.size) continue;
      byPath.set(p, f);
    }
    const files = Array.from(byPath.values());
    const mergedPack: StreetscapePackV1 = {
      ...pack,
      features: pack.features?.length ? pack.features : (prev?.pack.features || []),
      floor: pack.floor || prev?.pack.floor || { path: 'floor.png' },
      title: pack.title || prev?.pack.title || pack.id,
      attribution: pack.attribution || prev?.pack.attribution || '',
      open3dhk: pack.open3dhk || prev?.pack.open3dhk,
    };
    this.streetscapeExport = {
      pack: mergedPack,
      files,
      fileName: streetscapePackDownloadName(mergedPack),
    };
    this.persistStreetscapeUiSession();
  }

  private applyStreetscapeSourceProgress(signal: AbortSignal, p: { phase: string; current: number; total: number; message?: string }) {
    if (!this.job.owns(signal)) return;
    if (p.phase !== 'download') {
      if (p.phase === 'unpack') this.streetscapeStatus = this.i18n.t('streetscape.progressUnpack');
      this.persistStreetscapeUiSession();
      this.changeDetector.detectChanges();
      return;
    }
    if (p.message === 'probe') {
      this.streetscapeStatus = this.i18n.t('streetscape.progressProbe', {
        current: String(p.current),
        total: String(p.total),
      });
    } else if (p.message === 'index' || (p.current <= 0 && !(p.total > 0) && p.message !== 'fetch')) {
      this.streetscapeStatus = this.i18n.t('streetscape.progressIndex');
    } else if (p.total > 0) {
      const loaded = (p.current / (1024 * 1024)).toFixed(1);
      const total = (p.total / (1024 * 1024)).toFixed(1);
      const pct = Math.min(100, Math.round((100 * p.current) / p.total));
      this.streetscapeStatus = this.i18n.t('streetscape.progressDownload', {
        percent: String(pct),
        loaded,
        total,
      });
    } else {
      const loaded = (p.current / (1024 * 1024)).toFixed(1);
      this.streetscapeStatus = this.i18n.t('streetscape.progressDownloadUnknown', { loaded });
    }
    // Persist at most ~2×/sec during multi‑MB Range downloads (was every 64 KiB).
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!this.streetscapeProgressPersistAt || nowMs - this.streetscapeProgressPersistAt > 500) {
      this.streetscapeProgressPersistAt = nowMs;
      this.persistStreetscapeUiSession();
    }
    this.changeDetector.detectChanges();
  }

  private applyStreetscapeBakeProgress(signal: AbortSignal, p: StreetscapeProgress) {
    if (!this.job.owns(signal)) return;
    if (p.phase === 'download') {
      if (p.message === 'probe') {
        this.streetscapeStatus = this.i18n.t('streetscape.progressProbe', {
          current: String(p.current),
          total: String(p.total),
        });
      } else if (p.message === 'index' || ((p.loadedMb ?? 0) <= 0 && !(p.totalMb > 0) && p.message !== 'fetch')) {
        this.streetscapeStatus = this.i18n.t('streetscape.progressIndex');
      } else if (p.totalMb != null && p.totalMb > 0) {
        const loaded = (p.loadedMb ?? 0).toFixed(1);
        const pct = Math.min(100, Math.round((100 * (p.loadedMb ?? 0)) / p.totalMb));
        this.streetscapeStatus = this.i18n.t('streetscape.progressDownload', {
          percent: String(pct),
          loaded,
          total: p.totalMb.toFixed(1),
        });
      } else {
        this.streetscapeStatus = this.i18n.t('streetscape.progressDownloadUnknown', {
          loaded: (p.loadedMb ?? 0).toFixed(1),
        });
      }
    } else if (p.phase === 'unpack') {
      this.streetscapeStatus = this.i18n.t('streetscape.progressUnpack');
    } else if (p.phase === 'estimate' && p.mb != null) {
      this.streetscapeStatus = this.i18n.t('streetscape.estimate', { mb: p.mb.toFixed(1) });
    } else if (p.phase === 'floor') {
      this.streetscapeStatus = this.i18n.t('streetscape.progressFloor');
    } else if (p.phase === 'feature') {
      this.streetscapeStatus = this.i18n.t('streetscape.progressFeature', {
        current: p.current,
        total: p.total,
      });
    } else {
      this.streetscapeStatus = this.i18n.t('streetscape.busy');
    }
    this.persistStreetscapeUiSession();
    this.changeDetector.markForCheck();
  }
}
