import { Browser, expect, Page, test } from '@playwright/test';
import type {} from './seat';

async function room(browser: Browser, ids: string[]) {
  const pages = new Map<string, Page>();
  const links = new Set<string>();
  const routes = new Map<string, Promise<void>>();
  const failures: string[] = [];
  const key = (a: string, b: string) => [a, b].sort().join('/');
  for (const id of ids) {
    const page = await browser.newPage({ baseURL: test.info().project.use.baseURL });
    pages.set(id, page);
    await page.addInitScript(() => localStorage.setItem('udonarium.ui.tourDone', '1'));
    await page.exposeFunction('deliver', ({ batch, to }) => {
      for (const [other, target] of pages) {
        if (other === id || !links.has(key(id, other)) || (to && to !== other)) continue;
        const previous = routes.get(other) ?? Promise.resolve();
        routes.set(other, previous.then(async () => {
          await target.evaluate(({ id, batch }) => window.seat.receive(id, batch), { id, batch });
        }).catch(err => { if (!target.isClosed()) failures.push(String(err)); }));
      }
    });
    await page.goto('/?seat=' + id);
    await expect(page.locator('#app-table-layer')).toBeVisible();
    await expect.poll(() => page.evaluate(id => { try { window.seat.boot(id); return true; } catch { return false; } }, id)).toBe(true);
  }
  return {
    pages,
    async link(a: string, b: string, on = true) {
      if (on) links.add(key(a, b)); else links.delete(key(a, b));
      await Promise.all([[a, b], [b, a]].map(([from, to]) => pages.get(from)!.evaluate(
        ({ to, on }) => window.seat.link(to, on), { to, on })));
    },
    async close() {
      links.clear();
      await Promise.all(routes.values());
      await Promise.all([...pages.values()].map(p => p.close()));
      expect(failures).toEqual([]);
    },
  };
}

test('late join receives the board and subsequent chat', async ({ browser }) => {
  const session = await room(browser, ['Alice', 'Bob']);
  const [a, b] = session.pages.values();
  try {
    await a.evaluate(() => window.seat.put('e2e-pawn', 25));
    await session.link('Alice', 'Bob');
    await expect.poll(() => b.evaluate(() => window.seat.x('e2e-pawn'))).toBe(25);
    await a.evaluate(() => window.seat.message('roll for initiative'));
    await expect.poll(() => b.evaluate(() => window.seat.chat())).toEqual(['roll for initiative']);
  } finally { await session.close(); }
});

test('rejoining reconciles a move and a deletion with one copy of chat', async ({ browser }) => {
  const session = await room(browser, ['Alice', 'Bob']);
  const [a, b] = session.pages.values();
  try {
    await session.link('Alice', 'Bob');
    await a.evaluate(() => { window.seat.put('e2e-old', 10); window.seat.put('e2e-new', 15); window.seat.message('before'); });
    await expect.poll(() => b.evaluate(() => window.seat.x('e2e-old'))).toBe(10);
    await expect.poll(() => b.evaluate(() => window.seat.chat())).toEqual(['before']);
    await expect.poll(() => b.evaluate(() => window.seat.x('e2e-new'))).toBe(15);
    await session.link('Alice', 'Bob', false);
    await a.evaluate(() => { window.seat.put('e2e-new', 75); window.seat.remove('e2e-old'); });
    await expect(b.evaluate(() => window.seat.x('e2e-old'))).resolves.toBe(10);
    await session.link('Alice', 'Bob');
    await expect.poll(() => b.evaluate(() => [window.seat.x('e2e-new'), window.seat.x('e2e-old')])).toEqual([75, null]);
    expect(await b.evaluate(() => window.seat.chat())).toEqual(['before']);
  } finally { await session.close(); }
});

test('whisper visibility and public reports across three independent seats', async ({ browser }) => {
  const session = await room(browser, ['Alice', 'Bob', 'Carol']);
  const [a, b, c] = session.pages.values();
  try {
    await session.link('Alice', 'Bob');
    await session.link('Alice', 'Carol');
    await a.evaluate(() => { window.seat.message('public'); window.seat.message('whisper', 'Bob'); });
    await expect.poll(() => b.evaluate(() => window.seat.chat())).toEqual(['public', 'whisper']);
    await expect.poll(() => c.evaluate(() => window.seat.chat())).toEqual(['public']);
    await c.evaluate(() => window.seat.gm(true));
    await expect.poll(() => c.evaluate(() => window.seat.chat())).toEqual(['public', 'whisper']);
    for (const page of [a, b, c]) expect(await page.evaluate(() => window.seat.report())).toEqual(['public']);
  } finally { await session.close(); }
});

test('a low-quality seat keeps a direct character playable and fetches its model when switching to high', async ({ browser }) => {
  const session = await room(browser, ['Alice', 'Bob']);
  const [a, b] = session.pages.values();
  try {
    await b.evaluate(() => window.seat.quality('low'));
    await session.link('Alice', 'Bob');
    const imported = a.evaluate(() => window.seat.dropModel({ x: 420, y: 530, z: 0 }));
    const chooser = a.locator('.drop-create');
    await chooser.getByRole('radio').filter({ hasText: /直接 3D 角色棋子|Direct 3D character|3D キャラクターを直接配置/ }).click();
    await chooser.locator('.btn-primary').click();
    await imported;
    const local = await a.evaluate(() => window.seat.modelToken());
    expect(local.bytes).toBeGreaterThan(0);
    await expect.poll(() => b.evaluate(() => window.seat.modelToken())).toEqual({ ...local, bytes: 0 });
    await a.evaluate(id => window.seat.setPieceEffects(id), local.id);
    const piece = b.locator('game-character').filter({ has: b.locator('app-direct-model') }).last();
    const baked = piece.locator('.aura > .inverser');
    await expect(baked).toHaveCSS('opacity', '0.6');
    await expect(baked).toHaveCSS('transform', 'matrix(-1, 0, 0, -1, 0, 0)');
    const footprint = piece.locator('[appMovable]').first();
    const shape = await footprint.boundingBox();
    for (const panelId of ['menu.chat', 'menu.connection']) {
      const panel = b.locator(`[data-tour-panel="${panelId}"]`);
      await panel.getByRole('button', { name: 'close', exact: true }).click();
      await expect(panel).toBeHidden();
    }
    const point = await footprint.evaluate(el => {
      const rect = el.getBoundingClientRect();
      for (const y of [.5, .75, .25]) for (const x of [.5, .75, .25]) {
        const px = rect.left + rect.width * x, py = rect.top + rect.height * y;
        const target = document.elementFromPoint(px, py);
        if (el.contains(target) && !target.closest('.rotate-grab')) return { x: px, y: py };
      }
      const stack = document.elementsFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      throw new Error('Cannot reach piece at ' + JSON.stringify(rect) + '. Hit stack: ' + stack.slice(0, 8).map(e => e.tagName + '.' + e.className).join(', '));
    });
    await a.evaluate(() => window.seat.quality('low'));
    await b.evaluate(() => window.seat.quality('high'));
    await expect.poll(() => b.evaluate(() => window.seat.modelToken()), { timeout: 15000 }).toEqual(local);
    const native = piece.locator('app-direct-model');
    await expect(native.locator('canvas')).toBeVisible();
    await expect(native).toHaveCSS('opacity', '0.6');
    expect(await native.locator('canvas').evaluate(el => el.style.transform)).toMatch(/scale\(-1,\s*-1\)/);
    const high = await footprint.boundingBox();
    expect(high.width).toBeCloseTo(shape.width, 1);
    expect(high.height).toBeCloseTo(shape.height, 1);
    expect(await footprint.evaluate((el, p) => el.contains(document.elementFromPoint(p.x, p.y)), point)).toBe(true);
    await b.mouse.move(point.x, point.y);
    await b.mouse.down();
    await b.mouse.move(point.x + 70, point.y + 12, { steps: 12 });
    await b.mouse.up();
    await expect.poll(() => b.evaluate(async () => (await window.seat.modelToken()).x)).not.toBe(local.x);
    const moved = await b.evaluate(() => window.seat.modelToken());
    await expect.poll(() => a.evaluate(() => window.seat.modelToken())).toEqual(moved);
  } finally { await session.close(); }
});

test('the periodic catalog repairs a missed move without reconnecting', async ({ browser }) => {
  const session = await room(browser, ['Alice', 'Bob']);
  const [a, b] = session.pages.values();
  try {
    await session.link('Alice', 'Bob');
    await a.evaluate(() => window.seat.put('e2e-missed', 1));
    await expect.poll(() => b.evaluate(() => window.seat.x('e2e-missed'))).toBe(1);
    await a.evaluate(() => { window.seat.skipUpdate('e2e-missed'); window.seat.put('e2e-missed', 42); });
    expect(await b.evaluate(() => window.seat.x('e2e-missed'))).toBe(1);
    await expect.poll(() => b.evaluate(() => window.seat.x('e2e-missed')), { timeout: 35000, intervals: [250, 1000] }).toBe(42);
  } finally { await session.close(); }
});

test('reopening a connection discards old transport and object-store batches', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app-table-layer')).toBeVisible();
  const sent = await page.evaluate(() => window.seat.reopenWithQueuedMarkers());
  expect(sent.sort()).toEqual(['generation-new-object', 'generation-new-send']);
});
