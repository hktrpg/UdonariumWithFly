import { expect, test } from '@playwright/test';
import type {} from './seat';

test('direct terrain from glTF sidecars switches to baked art and survives folder packaging', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app-table-layer')).toBeVisible();
  await page.evaluate(() => window.seat.quality('medium'));
  const drop = page.evaluate(() => window.seat.dropModel());
  const chooser = page.locator('.drop-create');
  await expect(chooser).toBeVisible();
  await chooser.getByRole('radio').filter({ hasText: /直接 3D 地形|Direct 3D terrain|3D 地形を直接配置/ }).click();
  await chooser.locator('.btn-primary').click();
  await drop;
  const surface = page.locator('terrain app-direct-model canvas').last();
  await expect(surface).toBeVisible({ timeout: 10000 });
  await expect.poll(() => surface.evaluate((canvas: HTMLCanvasElement) => canvas.width)).not.toBe(300);
  await page.evaluate(() => window.seat.quality('low'));
  await expect(surface).toBeHidden();
  const files = await page.evaluate(() => window.seat.modelFiles());
  expect(files.names).toHaveLength(1);
  expect(files.missing).toEqual([]);
  expect(files.packed).toBe(true);
  expect(files.bytes).toBe(files.expected);
  expect(files.state).toBeGreaterThan(0);
  await page.evaluate(() => window.seat.archive());
  await page.reload();
  await expect(page.locator('#app-table-layer')).toBeVisible();
  await page.evaluate(() => window.seat.restoreArchive());
  await page.evaluate(() => window.seat.quality('high'));
  const restored = page.locator('terrain app-direct-model canvas').last();
  await expect(restored).toBeVisible({ timeout: 10000 });
  await page.evaluate(() => window.seat.rememberFolder());
  await page.reload();
  await expect(page.locator('#app-table-layer')).toBeVisible();
  await page.evaluate(() => window.seat.restoreFolder());
  await expect(restored).toBeVisible({ timeout: 10000 });
});

test('repeated static pieces reuse geometry and textures at 1, 10 and 30 pieces', async ({ page, browser }) => {
  await page.goto('/');
  await expect(page.locator('#app-table-layer')).toBeVisible();
  const rows = await page.evaluate(() => window.seat.benchmarkModels());
  console.log(JSON.stringify({ chromium: browser.version(), staticModelBench: rows }));
  for (const row of rows) {
    expect(row.geometries).toBe(row.shared ? 1 : row.count);
    expect(row.textures).toBe(row.shared ? 1 : row.count);
  }
});

test('a table switch while the import chooser is open cancels the drop', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app-table-layer')).toBeVisible();
  const drop = page.evaluate(() => window.seat.dropModel());
  const chooser = page.locator('.drop-create');
  await expect(chooser).toBeVisible();
  await page.evaluate(() => window.seat.switchTable());
  await chooser.getByRole('radio').filter({ hasText: /直接 3D 地形|Direct 3D terrain|3D 地形を直接配置/ }).click();
  await chooser.locator('.btn-primary').click();
  await drop;
  expect(await page.evaluate(() => window.seat.directTerrains())).toBe(0);
});

test('an unreadable folder model still restores the terrain and reports its baked fallback', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app-table-layer')).toBeVisible();
  const drop = page.evaluate(() => window.seat.dropModel());
  const chooser = page.locator('.drop-create');
  await chooser.getByRole('radio').filter({ hasText: /直接 3D 地形|Direct 3D terrain|3D 地形を直接配置/ }).click();
  await chooser.locator('.btn-primary').click();
  await drop;
  const files = await page.evaluate(async () => {
    const result = await window.seat.modelFiles();
    await window.seat.rememberFolder();
    return result;
  });
  await page.reload();
  await expect(page.locator('#app-table-layer')).toBeVisible();
  await page.evaluate(async name => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function () {
      if (this.name === name) return Promise.reject(new DOMException('Test media read failure', 'NotReadableError'));
      return read.call(this);
    };
    await window.seat.restoreFolder();
  }, files.names[0]);
  expect(await page.evaluate(() => window.seat.directTerrains())).toBe(1);
  await expect(page.locator('.ephemeral-notice')).toContainText(/3D/);
  await expect(page.locator('terrain app-direct-model canvas').last()).toBeHidden();
  const baked = page.locator('terrain').filter({ has: page.locator('app-direct-model') }).locator('.of-wall-bottom').last();
  await expect(baked).toBeVisible();

  await page.reload();
  await expect(page.locator('#app-table-layer')).toBeVisible();
  await page.evaluate(async name => {
    const media = await (await navigator.storage.getDirectory()).getDirectoryHandle('media');
    await media.removeEntry(name);
    await window.seat.restoreFolder();
  }, files.names[0]);
  expect(await page.evaluate(() => window.seat.directTerrains())).toBe(1);
  await expect(page.locator('.ephemeral-notice')).toContainText(/3D/);
  await expect(baked).toBeVisible();
});

test('latest excludes a previously saved sound while the older folder slot remains restorable', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app-table-layer')).toBeVisible();
  const wave = Buffer.alloc(52, 0);
  wave.write('RIFF'); wave.writeUInt32LE(44, 4); wave.write('WAVEfmt ', 8);
  wave.writeUInt32LE(16, 16); wave.writeUInt16LE(1, 20); wave.writeUInt16LE(1, 22);
  wave.writeUInt32LE(8000, 24); wave.writeUInt32LE(8000, 28); wave.writeUInt16LE(1, 32);
  wave.writeUInt16LE(8, 34); wave.write('data', 36); wave.writeUInt32LE(8, 40); wave.fill(128, 44);
  const id = await page.evaluate(async bytes => {
    const id = await window.seat.addTestAudio(bytes);
    await window.seat.audioBackup(true);
    const root = await navigator.storage.getDirectory();
    const rooms = await root.getDirectoryHandle('rooms');
    const room = await rooms.getDirectoryHandle('e2e');
    const latest = await room.getDirectoryHandle('latest');
    const recent = await (await room.getDirectoryHandle('recent', { create: true })).getDirectoryHandle('0', { create: true });
    for (const name of ['manifest.json', 'state.zip']) {
      const file = await (await latest.getFileHandle(name)).getFile();
      const writer = await (await recent.getFileHandle(name, { create: true })).createWritable();
      await writer.write(file); await writer.close();
    }
    await window.seat.audioBackup(false);
    const manifest = JSON.parse(await (await (await latest.getFileHandle('manifest.json')).getFile()).text());
    if (manifest.media.some(entry => entry.hash === id)) throw new Error('Latest still lists excluded audio');
    await window.seat.rememberFolder();
    return id;
  }, [...wave]);
  await page.reload();
  await expect(page.locator('#app-table-layer')).toBeVisible();
  await page.evaluate(() => window.seat.restoreFolder());
  expect(await page.evaluate(id => window.seat.hasAudio(id), id)).toBe(false);
  await page.evaluate(() => window.seat.restoreFolder('recent/0'));
  expect(await page.evaluate(id => window.seat.hasAudio(id), id)).toBe(true);
});

test('manual folder backup writes the exact snapshot presented to the player', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('udonarium.ui.tourDone', '1'));
  await page.goto('/');
  await expect(page.locator('#app-table-layer')).toBeVisible();
  await page.evaluate(() => window.seat.rememberFolder());
  await page.reload();
  await expect(page.locator('#app-table-layer')).toBeVisible();
  await page.evaluate(() => window.seat.message('before preview'));
  const write = page.evaluate(() => window.seat.previewFolderBackup());
  const modal = page.locator('.confirm-ui').filter({ has: page.locator('[data-choice="exclude"]') });
  await modal.locator('[data-choice="exclude"]').click();
  await modal.locator('.backup-details summary').first().click();
  await expect(modal.locator('.backup-details pre').first()).toContainText('fly_chat.xml');
  await page.evaluate(() => window.seat.message('after preview'));
  await modal.locator('.btn-primary').click();
  expect(await write).toBe(true);
  expect(await page.evaluate(async () => (await window.seat.folderService()).isBackupCurrent)).toBe(false);
  await page.reload();
  await expect(page.locator('#app-table-layer')).toBeVisible();
  await page.evaluate(() => window.seat.restoreFolder());
  expect(await page.evaluate(() => window.seat.chat())).toContain('before preview');
  expect(await page.evaluate(() => window.seat.chat())).not.toContain('after preview');
});

test('a newer folder commit invalidates an open preview and survives cancellation', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('udonarium.ui.tourDone', '1'));
  await page.goto('/');
  await expect(page.locator('#app-table-layer')).toBeVisible();
  await page.evaluate(() => window.seat.rememberFolder());
  await page.reload();
  await expect(page.locator('#app-table-layer')).toBeVisible();
  await page.evaluate(() => window.seat.message('before preview'));
  const write = page.evaluate(() => window.seat.previewFolderBackup());
  const modal = page.locator('.confirm-ui').filter({ has: page.locator('[data-choice="exclude"]') });
  await modal.locator('[data-choice="exclude"]').click();
  expect(await page.evaluate(async () => {
    window.seat.message('newer committed chat');
    return window.seat.flushFolder();
  })).toBe(true);
  await modal.locator('.btn-primary').click();
  await expect(modal).toContainText(/預覽期間|预览期间|プレビュー中|newer backup/i);
  await modal.locator('.footer-actions .btn:not(.btn-primary)').click();
  expect(await write).toBe(false);
  await page.reload();
  await expect(page.locator('#app-table-layer')).toBeVisible();
  await page.evaluate(() => window.seat.restoreFolder());
  expect(await page.evaluate(() => window.seat.chat())).toContain('newer committed chat');
});

for (const replace of [false, true]) {
  test('an in-flight write respects ' + (replace ? 'a replacement directory' : 'unbinding'), async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('udonarium.ui.tourDone', '1'));
    await page.goto('/');
    await expect(page.locator('#app-table-layer')).toBeVisible();
    await page.evaluate(() => window.seat.rememberFolder());
    await page.reload();
    await expect(page.locator('#app-table-layer')).toBeVisible();
    const race = page.evaluate(async replace => {
      const backup = await window.seat.folderService();
      const app = (window as any).ng.getComponent(document.querySelector('app-root'));
      const save = app.saveDataService;
      const original = save.saveRoomToDirectoryAsync;
      let pause: () => void, resume: () => void;
      const committed = new Promise<void>(resolve => { pause = resolve; });
      const released = new Promise<void>(resolve => { resume = resolve; });
      save.saveRoomToDirectoryAsync = async (...args) => {
        await original.apply(save, args);
        pause();
        await released;
      };
      const root = await navigator.storage.getDirectory();
      const newFolder = await root.getDirectoryHandle('replacement', { create: true });
      const picker = window.showDirectoryPicker;
      try {
        backup.markContentTrusted();
        const pending = backup.flush();
        await committed;
        await backup.unbindFolder();
        if (replace) {
          window.showDirectoryPicker = async () => newFolder;
          if (!await backup.bindFolder()) throw new Error('Could not bind the second directory');
        }
        resume();
        const ok = await pending;
        const touched = await newFolder.getDirectoryHandle('rooms').then(() => true, () => false);
        return { ok, touched, status: backup.status, current: backup.isBackupCurrent, savedAt: backup.lastSavedAt };
      } finally {
        resume();
        save.saveRoomToDirectoryAsync = original;
        window.showDirectoryPicker = picker;
      }
    }, replace);
    if (replace) {
      const modal = page.locator('.confirm-ui').filter({ has: page.locator('[data-choice="exclude"]') });
      await modal.locator('[data-choice="exclude"]').click();
      await modal.locator('.btn-primary').click();
    }
    expect(await race).toEqual({ ok: false, touched: false, status: replace ? 'ready' : 'unbound', current: false, savedAt: null });
  });
}
