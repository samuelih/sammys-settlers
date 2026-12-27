import { expect, test, type Page } from '@playwright/test';

/** Connect a separate browser session to the same live server. */
async function connect(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByTestId('host-input').fill('localhost');
  await page.getByTestId('port-input').fill(process.env.JS_WS_PORT ?? '8888');
  await page.getByTestId('connect-button').click();
  await expect(page.getByTestId('lobby-screen')).toBeVisible({ timeout: 15_000 });
}

test('two independent players join, seat, start and exchange chat', async ({ page, browser }) => {
  test.setTimeout(90_000);
  await connect(page);
  const guestContext = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const guest = await guestContext.newPage();
    await connect(guest);
    const suffix = Date.now().toString().slice(-7);
    const game = 'multi' + suffix;
    const hostName = 'Host' + suffix;
    const guestName = 'Guest' + suffix;
    await page.getByTestId('new-game-button').click();
    await page.getByTestId('newgame-name').fill(game);
    await page.getByTestId('newgame-nick').fill(hostName);
    await expect(page.getByTestId('newgame-options-loading')).toHaveCount(0, { timeout: 15_000 });
    await page.getByTestId('newgame-create').click();
    await expect(page.getByTestId('game-room')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('sit-0').click();
    await expect(page.getByTestId('seat-occupant-0')).toContainText(hostName);

    await guest.getByTestId('lobby-nickname').fill(guestName);
    await guest.getByTestId('join-' + game).click({ timeout: 15_000 });
    await expect(guest.getByTestId('game-room')).toBeVisible({ timeout: 15_000 });
    await expect(guest.getByTestId('seat-occupant-0')).toContainText(hostName);
    await guest.getByTestId('sit-1').click();
    await expect(page.getByTestId('seat-occupant-1')).toContainText(guestName);
    await page.getByTestId('start-game').click();
    await expect(page.getByTestId('game-started')).toBeVisible({ timeout: 30_000 });
    await expect(guest.getByTestId('game-started')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('board-svg')).toBeVisible();
    await expect(guest.getByTestId('board-svg')).toBeVisible();
    const message = 'Hello from the guest ' + suffix;
    await guest.getByTestId('chat-input').fill(message);
    await guest.getByTestId('chat-input').press('Enter');
    const line = page.getByTestId('game-log').locator('p[data-kind="chat"]', { hasText: message });
    await expect(line).toContainText(guestName, { timeout: 15_000 });
  } finally {
    await guestContext.close();
  }
});
