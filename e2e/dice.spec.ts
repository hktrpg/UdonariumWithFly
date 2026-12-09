import { expect, test } from '@playwright/test';
import type {} from './seat';

test('ordinary chat keeps the local dice engine cold and later rolls reuse its code', async ({ page }) => {
  const engines: string[] = [];
  page.on('request', request => { if (/bcdice-loader[^/]*\.js/.test(request.url())) engines.push(request.url()); });
  await page.goto('/');
  await expect(page.locator('#app-table-layer')).toBeVisible();
  await page.evaluate(() => window.seat.dice('hello everyone'));
  expect(engines).toHaveLength(0);
  const results = await page.evaluate(async () => await Promise.all([
    window.seat.dice('1D1', 'legacy-missing-system'), window.seat.dice('1D1'),
  ]));
  expect(results.every(value => value?.result.includes('1'))).toBe(true);
  expect(engines).toHaveLength(1);
  await page.evaluate(() => window.seat.dice('1D1'));
  expect(engines).toHaveLength(1);
  const order = await page.evaluate(async () => {
    const completed: string[] = [];
    const roll = (command: string) => window.seat.dice(command).then(value => {
      if (value?.result) completed.push(command);
    });
    await Promise.all([roll('x8 1D1'), roll('1D1')]);
    return completed;
  });
  expect(order).toEqual(['x8 1D1', '1D1']);
  const help = await page.evaluate(() => window.seat.diceHelp('Cthulhu'));
  expect(help.length).toBeGreaterThan(0);
  expect((await page.evaluate(() => window.seat.dice('CC<=100', 'Cthulhu')))?.result).toBeTruthy();
  expect(engines).toHaveLength(1);
});

test('configured dice API supplies results and help without loading the local engine', async ({ page }) => {
  const engines: string[] = [];
  page.on('request', request => { if (/bcdice-loader[^/]*\.js/.test(request.url())) engines.push(request.url()); });
  await page.route('**/test-dice/v2/game_system/**', route => route.fulfill({ json: route.request().url().includes('/roll?')
    ? { text: '1D1 → 1', rands: [{ value: 1, sides: 1 }] } : { help_message: 'remote help' } }));
  await page.goto('/');
  await expect(page.locator('#app-table-layer')).toBeVisible();
  await page.evaluate(() => window.seat.useTestDiceApi());
  expect((await page.evaluate(() => window.seat.dice('1D1')))?.result).toContain('1D1 → 1');
  expect(await page.evaluate(() => window.seat.diceHelp('DiceBot'))).toContain('remote help');
  expect(engines).toHaveLength(0);
});
