import type { ChatTab } from './chat-tab';

export interface ReportEntry {
  id: string;
  time: number;
  speaker: string;
  text: string;
  chapter: string;
  highlight: boolean;
  omitted: boolean;
}

export function reportEntries(tabs: ChatTab[], from: number, until: number, operations: boolean): ReportEntry[] {
  return tabs.filter(tab => !tab.isPrivate && !tab.isArchived).flatMap(tab =>
    tab.chatMessages.filter(m => !m.isDirect && !m.isSecret && (operations || !m.isOperationLog)
      && m.timestamp >= from && m.timestamp <= until)
      .map(m => ({ id: m.identifier, time: m.timestamp, speaker: m.name, text: m.text,
        chapter: '', highlight: false, omitted: false })))
    .sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
}

// Prevent names and public chat from becoming active links, HTML or embedded assets on export.
function markdownText(value: string): string {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/([\\`*_{}\[\]()#!|~+\-.])/g, '\\$1');
}

export function renderReport(title: string, entries: ReportEntry[]): string {
  const lines = ['# ' + markdownText(title), ''];
  for (const entry of entries.filter(item => !item.omitted)) {
    if (entry.chapter.trim()) lines.push('## ' + markdownText(entry.chapter), '');
    const speaker = markdownText(entry.speaker);
    const text = markdownText(entry.text).replace(/\r?\n/g, '  \n');
    lines.push((entry.highlight ? '> ' : '') + '**' + speaker + '**　' + text, '');
  }
  return lines.join('\n');
}
