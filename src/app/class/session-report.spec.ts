import { ChatTab } from './chat-tab';
import { reportEntries, renderReport } from './session-report';

describe('public session report', () => {
  it('filters before creating editable rows, including when the user can see private chat', () => {
    const tab = new ChatTab(); tab.initialize();
    const side = new ChatTab(); side.initialize(); side.isPrivate = true;
    try {
      tab.addMessage({ text: 'visible', name: 'A', timestamp: 42 });
      tab.addMessage({ text: 'secret result', tag: 'secret', timestamp: 42 });
      tab.addMessage({ text: 'whisper', to: 'B', timestamp: 42 });
      tab.addMessage({ text: 'outside', timestamp: 41 });
      side.addMessage({ text: 'private tab', timestamp: 42 });
      const entries = reportEntries([tab, side], 42, 42, true);
      expect(entries.map(e => e.text)).toEqual(['visible']);
      entries[0].chapter = 'Round 1';
      entries[0].text = '<img src=x>';
      entries[0].highlight = true;
      const text = renderReport('Session', entries);
      expect(text).toContain('## Round 1');
      expect(text).toContain('&lt;img src=x&gt;');
      expect(tab.chatMessages[0].text).toBe('visible');
      entries[0].omitted = true;
      expect(renderReport('Session', entries)).not.toContain('Round');
    } finally { tab.destroy(); side.destroy(); }
  });
});
