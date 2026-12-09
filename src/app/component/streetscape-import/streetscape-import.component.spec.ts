import { ImageStorage } from '@udonarium/core/file-storage/image-storage';
import { TableFloorCropComponent } from 'component/table-floor-crop/table-floor-crop.component';
import { PanelService } from 'service/panel.service';
import { TableFloorCropService } from 'service/table-floor-crop.service';
import { GameTable } from '@udonarium/game-table';
import { StreetscapeJobService } from 'service/streetscape-job.service';
import { StreetscapeImportComponent } from './streetscape-import.component';

describe('Deferred streetscape facade import', () => {
  it('closes only the cancelled floor crop and ignores late changes from its editor', async () => {
    const panels = jasmine.createSpyObj('PanelService', ['open', 'close']);
    const i18n = jasmine.createSpyObj('I18nService', ['t']);
    const detector = jasmine.createSpyObj('ChangeDetectorRef', ['markForCheck']);
    const pointer = jasmine.createSpyObj('PointerDeviceService', [], { pointers: [] });
    const first = new TableFloorCropComponent(panels, i18n, detector);
    const next = new TableFloorCropComponent(panels, i18n, detector);
    panels.open.and.returnValues(first, next);
    spyOn(PanelService, 'bringTourPanelToFront').and.returnValue(false);
    spyOn(ImageStorage.instance, 'get').and.returnValue(jasmine.createSpyObj('ImageFile', [], { url: 'aerial', isEmpty: false }));
    const crop = new TableFloorCropService(panels, pointer, i18n);
    const table = new GameTable('crop-table');
    const job = new StreetscapeJobService();
    try {
      const old = crop.open(table, { signal: job.begin() });
      first.setPct('left', 7);
      job.cancel();
      expect(await old).toBe('cancel');
      expect(crop.livePreviewFor(table.identifier)).toBeNull();
      const replacement = crop.open(table, { signal: job.begin() });
      next.setPct('left', 22);
      first.setPct('left', 40);
      first.apply();
      first.skip();
      expect(panels.close).toHaveBeenCalledTimes(1);
      expect(crop.livePreviewFor(table.identifier).left).toBe(22);
      expect(table.floorCropJson || '').toBe('');
      next.apply();
      expect(await replacement).toBe('apply');
      expect(JSON.parse(table.floorCropJson).left).toBe(22);
    } finally {
      job.ngOnDestroy();
    }
  });

  it('ignores an old confirmation after cancellation and leaves the next job in control', async () => {
    const job = new StreetscapeJobService();
    let confirm: (accepted: boolean) => void;
    const modal = jasmine.createSpyObj('ModalService', ['open']);
    modal.open.and.returnValue(new Promise<boolean>(resolve => { confirm = resolve; }));
    const changeDetector = jasmine.createSpyObj('ChangeDetectorRef', ['markForCheck']);
    const i18n = jasmine.createSpyObj('I18nService', ['t']);
    const panel = new StreetscapeImportComponent(changeDetector, modal, null, i18n, job, null);
    const table = new GameTable('facade-test-table');
    spyOnProperty(panel, 'canActivate').and.returnValue(true);
    spyOnProperty(panel, 'viewTable').and.returnValue(table);
    panel.streetscapeDeferred = {
      tableId: table.identifier, sheet: 'sheet', buildingIds: ['building'], maxFeatures: 1,
      estimatedFacadeBytes: 0, worldExtent: null,
    };

    try {
      const old = panel.downloadDeferredFacades();
      expect(modal.open).toHaveBeenCalledTimes(1);
      expect(job.busy).toBeTrue();
      job.cancel();
      const replacement = job.begin();
      job.setStatus('Waiting for the next import');
      confirm(true);
      await old;
      expect(job.owns(replacement)).toBeTrue();
      expect(job.status).toBe('Waiting for the next import');
      expect(modal.open).toHaveBeenCalledTimes(1);
    } finally {
      job.ngOnDestroy();
    }
  });
});
