import { AfterViewInit, Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import saveAs from 'file-saver';
import { TableSelecter } from '@udonarium/table-selecter';
import { reportEntries, renderReport, ReportEntry } from '@udonarium/session-report';
import { ChatMessage } from '@udonarium/chat-message';
import { ChatTab } from '@udonarium/chat-tab';
import { ChatTabList } from '@udonarium/chat-tab-list';
import { ObjectStore } from '@udonarium/core/synchronize-object/object-store';
import { Network, EventSystem } from '@udonarium/core/system';
import { UUID } from '@udonarium/core/system/util/uuid';
import { ChatMessageService } from 'service/chat-message.service';
import { ModalService } from 'service/modal.service';
import { PanelService } from 'service/panel.service';
import { SaveDataService } from 'service/save-data.service';
import { I18nService } from 'service/i18n.service';

@Component({
    selector: 'app-chat-log-output',
    templateUrl: './chat-log-output.component.html',
    styleUrls: ['../shared/settings-ui.css', './chat-log-output.component.css'],
    standalone: false
})
export class ChatLogOutputComponent implements OnInit, AfterViewInit {
  @ViewChild('select', { static: false }) select: ElementRef<HTMLSelectElement>;
  
  private static isAllTabs = false;
  private static logFormat: number = 1;
  private static dateFormat: string = 'HH:mm';
  private static isWriteOerationLog: boolean = true;

  selectedTabs: ChatTab[] = [];
  panelId;

  isSaveing: boolean = false;
  progresPercent: number = 0;

  get isAllTabs(): boolean { return ChatLogOutputComponent.isAllTabs; }
  set isAllTabs(isAllTabs: boolean) { ChatLogOutputComponent.isAllTabs = isAllTabs; }

  get logFormat(): number { return ChatLogOutputComponent.logFormat; }
  set logFormat(logFormat: number) { ChatLogOutputComponent.logFormat = logFormat; }

  get dateFormat(): string { return ChatLogOutputComponent.dateFormat; }
  set dateFormat(dateFormat: string) { ChatLogOutputComponent.dateFormat = dateFormat; }

  get isWriteOerationLog(): boolean { return ChatLogOutputComponent.isWriteOerationLog; }
  set isWriteOerationLog(isWriteOerationLog: boolean) { ChatLogOutputComponent.isWriteOerationLog = isWriteOerationLog; }
  
  //get tabName(): string { return this.selectedTab.name; }
  //set tabName(tabName: string) { this.selectedTab.name = tabName; }

  get chatTabs(): ChatTab[] { return this.chatMessageService.chatTabs; }
  tabLabel(tab: ChatTab): string {
    if (!tab || tab.name === '') return this.i18n.t('chat.unnamedTab');
    return ChatTabList.localizedName(tab);
  }
  get isEmpty(): boolean { return this.chatMessageService.chatTabs.length < 1 }

  get isDisable(): boolean { return this.isEmpty || this.isSaveing || (!this.isAllTabs && this.selectedTabs.length === 0) }

  get roomName():string {
    let roomName = Network.peer && 0 < Network.peer.roomName.length
      ? Network.peer.roomName
      : this.i18n.t('room.dataFallback');
    return roomName;
  }

  constructor(
    private modalService: ModalService,
    private panelService: PanelService,
    private chatMessageService: ChatMessageService,
    private saveDataService: SaveDataService,
    private i18n: I18nService
  ) { }

  GuestMode() {
    return Network.GuestMode();
  }


  ngOnInit() {
    Promise.resolve().then(() => { this.refreshPanelTitle(); this.panelService.isAbleFullScreenButton = false });
    EventSystem.register(this)
      .on('DELETE_GAME_OBJECT', 1000, event => {
        this.dirtyReport = true;
        if (this.selectedTabs.length == 0 || !event.data.identifier) return;
        let object = ObjectStore.instance.get(event.data.identifier);
        if (!object) {
          this.selectedTabs = this.selectedTabs.filter(tab => tab && tab.identifier != event.data.identifier);
        }
        this.selectTabsApplay();
      })
      .on('UPDATE_GAME_OBJECT', event => {
        if (['chat', 'chat-tab', 'chat-tab-list'].includes(event.data.aliasName)) this.dirtyReport = true;
      })
      .on('LOCALE_CHANGED', () => this.refreshPanelTitle());
    this.panelId = UUID.generateUuid();
  }

  ngAfterViewInit() {
    this.selectTabsApplay();
  }

  ngOnDestroy() {
    EventSystem.unregister(this);
  }

  onChangeSelectTabs() {
    if (!this.select) return;
    this.selectedTabs = Array.from(this.select.nativeElement.options)
      .filter(option => option.selected)
      .map(elm => ObjectStore.instance.get<ChatTab>(elm.value))
      .filter(tab => tab);
  }

  selectTabsApplay() {
    if (!this.select || this.isAllTabs) return;
    const selectedTabsIdentifier = this.selectedTabs.map(tab => tab.identifier);
    Array.from(this.select.nativeElement.options).forEach(elm => {
      elm.selected = selectedTabsIdentifier.includes(elm.value);
    });
  }

  reportFrom = '';
  reportUntil = '';
  report: ReportEntry[] = [];
  reportPreview = '';
  draftError = false;
  private draftKey = '';
  private draft = new Map<string, ReportEntry>();
  private collectedIds: string[] = [];
  private dirtyReport = true;

  ngDoCheck() {
    if (this.logFormat !== 3) return;
    const room = Network.peer?.roomId || TableSelecter.instance.viewTable?.identifier || '';
    const key = JSON.stringify(['session-report-v1', room, Network.peer?.roomName, Network.peer?.hasPassword, Network.peer?.userId || 'local']);
    if (key === this.draftKey) {
      if (this.dirtyReport) {
        const rows = this.selectedDraft();
        if (rows.length !== this.report.length || rows.some((row, i) => row !== this.report[i])) {
          this.report = rows;
          this.reportPreview = '';
        }
        this.dirtyReport = false;
      }
      return;
    }
    this.draft.clear();
    this.collectedIds = [];
    this.draftKey = key;
    this.report = [];
    this.reportPreview = '';
    this.draftError = false;
    try {
      const saved = JSON.parse(localStorage.getItem(key) || '[]');
      // The original format stored only the last collected entries.
      const entries: ReportEntry[] = Array.isArray(saved) ? saved : saved.entries;
      for (const entry of entries) {
        if (entry && typeof entry.id === 'string') this.draft.set(entry.id, entry);
      }
      this.collectedIds = Array.isArray(saved) ? [...this.draft.keys()] : (Array.isArray(saved.selectedIds) ? saved.selectedIds : []);
      this.report = this.selectedDraft();
    } catch { this.draftError = true; }
  }

  private selectedDraft(): ReportEntry[] {
    return this.visibleDraft(this.collectedIds.map(id => this.draft.get(id)));
  }

  private visibleDraft(entries: ReportEntry[]): ReportEntry[] {
    const publicTabs = new Set(this.chatTabs.filter(tab => !tab.isPrivate && !tab.isArchived));
    return entries.filter(entry => {
      if (!entry || typeof entry.text !== 'string' || typeof entry.chapter !== 'string') return false;
      const message = ObjectStore.instance.get<ChatMessage>(entry.id);
      return message?.aliasName === 'chat' && publicTabs.has(message.parent as ChatTab) && !message.isDirect && !message.isSecret;
    });
  }

  collectReport() {
    const tabs = this.isAllTabs ? this.chatTabs : this.selectedTabs;
    const entries = reportEntries(tabs, this.reportFrom ? Date.parse(this.reportFrom) : -Infinity,
      this.reportUntil ? Date.parse(this.reportUntil) : Infinity, this.isWriteOerationLog);
    for (const entry of entries) {
      if (!this.draft.has(entry.id)) this.draft.set(entry.id, entry);
    }
    this.collectedIds = entries.map(entry => entry.id);
    this.report = this.selectedDraft();
    this.persistReport();
  }

  persistReport() {
    this.reportPreview = '';
    try {
      localStorage.setItem(this.draftKey, JSON.stringify({ entries: [...this.draft.values()], selectedIds: this.collectedIds }));
      this.draftError = false;
    } catch { this.draftError = true; }
  }

  previewReport() {
    this.report = this.visibleDraft(this.report);
    this.reportPreview = renderReport(this.roomName, this.report);
  }

  exportReport() {
    this.previewReport();
    saveAs(new Blob([this.reportPreview], { type: 'text/markdown;charset=utf-8' }), this.roomName + '-report.md');
  }

  saveLog() {
    if (this.GuestMode()) return;
    if (this.isDisable) return;
    const fileName = this.roomName + '_chatLog_' + (this.isAllTabs ? this.i18n.t('chatLog.fileAllTabs') : this.tabLabel(this.selectedTabs[0]) + (this.selectedTabs.length > 1 ? this.i18n.t('chatLog.fileAndOthers') : ''));
    const tabs = this.isAllTabs ? null : this.selectedTabs;
    this.saveDataService.saveChatLog(this.logFormat, fileName, tabs, this.dateFormat, this.isWriteOerationLog);
  }

  async saveLogWithImages() {
    if (this.isDisable) return;
    const fileName = this.roomName + '_chatLogWithImages_' + (this.isAllTabs ? this.i18n.t('chatLog.fileAllTabs') : this.tabLabel(this.selectedTabs[0]) + (this.selectedTabs.length > 1 ? this.i18n.t('chatLog.fileAndOthers') : ''));
    const tabs = this.isAllTabs ? null : this.selectedTabs;

    this.isSaveing = true;
    this.progresPercent = 0;

    await this.saveDataService.saveChatLogAsync(this.logFormat, fileName, tabs, this.dateFormat, this.isWriteOerationLog, percent => {
      this.progresPercent = percent;
    });

    setTimeout(() => {
      this.isSaveing = false;
      this.progresPercent = 0;
    }, 500);
  }

  private refreshPanelTitle() {
    this.modalService.title = this.panelService.title = this.i18n.t('chatLog.title');
  }
}