import { expect, test } from '@playwright/test';
import { FinderPage } from './pages/FinderPage.ts';

test.describe('Quest board', () => {
  let finder: FinderPage;
  const errors: string[] = [];

  test.beforeEach(async ({ page }) => {
    errors.length = 0;
    page.on('pageerror', (e) => errors.push(e.message));
    finder = new FinderPage(page);
  });

  test.afterEach(() => {
    expect(errors, 'no uncaught page errors').toEqual([]);
  });

  test('the list renders before the 3D globe loads', async ({ page }) => {
    await page.goto('/');
    await expect(finder.rows.first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Quest board' })).toBeVisible();
    // The globe arrives later, once the page is idle, and offers a pause control.
    await expect(page.getByRole('img', { name: /Rotating globe of hackathons/ })).toBeAttached({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: 'Pause globe' })).toBeVisible();
  });

  test('a format filter narrows the list, shows a chip, and clears', async () => {
    await finder.goto();
    const all = await finder.count();
    await finder.filters.getByRole('button', { name: /^Online/ }).click();
    await expect.poll(() => finder.count()).toBeLessThan(all);
    const chip = finder.board.getByRole('button', { name: 'Remove filter: Online' });
    await expect(chip).toBeVisible();
    await finder.board.getByRole('button', { name: 'Clear all' }).click();
    await expect(chip).toBeHidden();
    await expect.poll(() => finder.count()).toBe(all);
  });

  test('details show the deadline with its date and close on Escape', async ({ page }) => {
    await finder.goto();
    const { dialog } = await finder.openDetails(finder.rows.first());
    await expect(dialog.getByRole('link', { name: /^Register on/ })).toBeVisible();
    // A timed deadline gets a ticking timer; a date without a time gets the date and a note instead.
    const timer = dialog.getByRole('timer');
    if (await timer.count()) await expect(timer).toBeVisible();
    else await expect(dialog.locator('.deadline-when')).toContainText('no time');
    // The deadline line shows the date, and says "your local time" only when the listing gives a time of day.
    const when = dialog.locator('.deadline-when');
    await expect(when).toHaveText(/\d{4}/);
    await expect(when).not.toHaveText(/[A-Z][a-z]+\/[A-Z]/); // no raw IANA zone such as Asia/Calcutta
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('each listing has a quest route, and Dash runs to today in the details', async ({ page }) => {
    await finder.goto();
    const row = finder.rows.first();
    await expect(row.locator('.qr-cap')).toHaveText(/now|Next|Wrapped/);
    const { dialog } = await finder.openDetails(row);
    await expect(dialog.getByRole('heading', { name: 'Quest route' })).toBeVisible();
    const stages = dialog.getByRole('list', { name: /^Stages of / });
    await expect(stages.getByRole('listitem').first()).toBeVisible();
    // Dash starts when the route scrolls into view, stops at today, then says how the quest stands.
    await dialog.locator('.qr-full').scrollIntoViewIfNeeded();
    await expect(dialog.locator('.qr-full .dash')).not.toHaveClass(/is-running/);
    await expect(dialog.locator('.qr-say')).toBeVisible();
    await page.keyboard.press('Escape');
  });

  test('the map loads its worker and draws the globe', async ({ page }) => {
    await finder.goto();
    const worker = page.waitForResponse((r) => /maplibre-gl-worker[^/]*\.mjs/.test(r.url()));
    const consoleErrors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: /Map/ }).click();
    expect((await worker).status()).toBe(200);
    await expect(page.getByRole('region', { name: /^3D map of \d+/ }).locator('canvas')).toBeVisible();
    await page.waitForTimeout(1500);
    expect(consoleErrors.filter((e) => /worker/i.test(e))).toEqual([]);
  });

  test('two quick filter clicks both apply', async ({ page }) => {
    await finder.goto();
    const domains = finder.filters.getByRole('group', { name: /^Domain/ });
    const chips = domains.getByRole('button');
    await chips.nth(0).click();
    await chips.nth(1).click();
    await expect(chips.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(chips.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/domain=[^&]+%2C|domain=[^&]+,/);
  });

  test('closing the detail panel puts focus back on the listing that opened it', async ({ page }) => {
    await finder.goto();
    const title = finder.rows.first().locator('.row-open');
    await title.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog').first();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(title).toBeFocused();
  });

  test('more places to find events: links, and Luma loads only when asked', async ({ page }) => {
    test.setTimeout(75_000);
    const luma: string[] = [];
    page.on('request', (r) => r.url().includes('luma.com') && luma.push(r.url()));
    // A search with no matches keeps the page short, so the section is reached without scrolling past 40 rows.
    await page.goto('/?q=zzzqqqxxx');
    await expect(page.getByRole('heading', { name: /No hackathons match/ })).toBeVisible();
    const more = page.getByRole('region', { name: 'More places to find events' });
    await more.scrollIntoViewIfNeeded();
    await expect(more.getByRole('link', { name: /Heap Heap Hurray/ })).toHaveAttribute('href', 'https://www.heapheaphurray.com');
    await expect(more.getByRole('link', { name: /Luma Discover/ })).toHaveAttribute('rel', 'noopener noreferrer');
    expect(luma).toEqual([]);
    await more.getByRole('button', { name: 'Show Luma calendars' }).click();
    await expect(more.locator('iframe.luma-frame')).toHaveAttribute('src', /^https:\/\/luma\.com\/embed\/calendar\/cal-/);
    const tab = more.getByRole('button', { name: 'ETHGlobal' });
    await tab.scrollIntoViewIfNeeded();
    await tab.click();
    await expect(tab).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });
    await expect(more.locator('iframe.luma-frame')).toHaveAttribute('title', 'ETHGlobal events on Luma', { timeout: 20_000 });
  });

  test('the calendar shows a month grid with colour-coded dates that open details', async ({ page }) => {
    await finder.goto();
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: /Calendar/ }).click();
    const grid = page.locator('table.cal-grid');
    await expect(grid.getByRole('columnheader', { name: 'Mon' })).toBeVisible();
    await expect(page.locator('.cal-legend li')).toHaveText(['Registration opens or closes', 'Starts, or live now', 'Ends']);
    // Find a day with marks, pick it, and open one event from the day list.
    const chip = grid.locator('.cal-chip').first();
    await expect(chip).toBeVisible();
    const kinds = await grid.locator('.cal-chip').evaluateAll((els) => [...new Set(els.map((e) => [...e.classList].find((c) => c.startsWith('k-'))))]);
    expect(kinds.length).toBeGreaterThan(1);
    await page.getByRole('button', { name: 'Next month' }).click();
    await page.getByRole('button', { name: 'Today' }).click();
    const list = page.locator('.cal-day-list');
    await expect(list).toBeVisible();
    const day = grid.locator('td:has(.cal-chip) .cal-day').first();
    await day.click();
    await list.locator('.linkish').first().click();
    await expect(page.getByRole('dialog').first()).toBeVisible();
  });

  test('the calendar works from the keyboard: arrows move between days, Enter lists the day', async ({ page }) => {
    await page.goto('/?view=months');
    const grid = page.locator('table.cal-grid');
    const stop = grid.locator('.cal-day[tabindex="0"]');
    await expect(stop).toHaveCount(1);
    await stop.focus();
    const start = await stop.getAttribute('data-day');
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-day'))).not.toBe(start);
    await page.keyboard.press('Enter');
    await expect(page.locator('.cal-day-list h4')).toBeFocused();
  });

  test('accepting a quest adds XP, a toast, an achievement and a quest log entry', async ({ page }) => {
    await finder.goto();
    const row = finder.rows.first();
    const name = await finder.title(row).innerText();
    await row.getByRole('button', { name: 'Accept quest' }).click();
    const status = page.getByRole('status').filter({ hasText: 'Challenge accepted' });
    await expect(status).toBeVisible();
    await expect(page.getByRole('status').getByText('First quest')).toBeVisible();
    await expect(row.getByRole('button', { name: 'In quest log' })).toHaveAttribute('aria-pressed', 'true');
    await expect(finder.questLogButton).toHaveAccessibleName(/1 quests/);

    await finder.questLogButton.click();
    const log = page.getByRole('dialog', { name: 'Quest log' });
    await expect(log).toBeVisible();
    await expect(log.getByRole('button', { name, exact: true })).toBeVisible();
    await expect(log.getByRole('listitem').filter({ hasText: 'First quest' }).getByText('Unlocked')).toBeAttached();
  });

  test('details offer anonymous ratings with a human check', async () => {
    await finder.goto();
    const { dialog } = await finder.openDetails(finder.rows.first());
    await expect(dialog.getByRole('heading', { name: 'Ratings from visitors' })).toBeVisible();
    await expect(dialog.getByRole('group', { name: 'Your rating' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Submit rating' })).toBeVisible();
    await expect(dialog.getByText('One rating per browser per hackathon', { exact: false })).toBeVisible();
  });

  test('reduced motion hides the globe pause control and keeps everything usable', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await finder.goto();
    await expect(page.getByRole('button', { name: 'Pause globe' })).toHaveCount(0);
    const { dialog } = await finder.openDetails(finder.rows.first());
    await expect(dialog).toBeVisible();
  });

  test('with no saved choice the theme follows the device', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await finder.goto();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('the light theme applies from a saved choice', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await finder.goto();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('the theme toggle repaints every surface, the hero, globe stage and map included', async ({ page }) => {
    test.setTimeout(90_000); // two basemap loads in software WebGL
    await page.emulateMedia({ colorScheme: 'dark' }); // with no saved choice the site follows the device
    await finder.goto();
    const bg = (sel: string) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).backgroundColor);
    const darkHero = await bg('.hero');
    const darkStage = await bg('.hero-stage');
    await page.getByRole('button', { name: 'Switch to light theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect(await bg('.hero')).not.toBe(darkHero);
    expect(await bg('.hero-stage')).not.toBe(darkStage);
    expect(await bg('.hero')).toBe(await bg('body'));
    // The map loads the basemap for the current theme and swaps it on the next toggle.
    const styles: string[] = [];
    page.on('request', (r) => r.url().includes('style.json') && styles.push(r.url().split('/maps/')[1]?.split('/')[0] ?? ''));
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: /Map/ }).click();
    await expect.poll(() => styles, { timeout: 40_000 }).toContain('dataviz');
    await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    await expect.poll(() => styles, { timeout: 40_000 }).toContain('dataviz-dark');
  });
});

test.describe('Phone @phone', () => {
  test('filters picked in the phone sheet stay applied after it closes', async ({ page }) => {
    const finder = new FinderPage(page);
    await finder.goto();
    const all = await finder.count();
    await page.getByRole('button', { name: /^Filters/ }).click();
    await finder.filters.getByRole('button', { name: /^Online/ }).click();
    const show = finder.filters.getByRole('button', { name: /^Show [\d,]+ hackathons$/ });
    await show.click();
    await expect(finder.filters).toHaveAttribute('inert', '');
    await expect(page).toHaveURL(/mode=online/);
    await expect.poll(() => finder.count()).toBeLessThan(all);
  });

  test('filters open as a bottom sheet that the Back button closes', async ({ page }) => {
    const finder = new FinderPage(page);
    await finder.goto();
    await page.getByRole('button', { name: /^Filters/ }).click();
    const show = finder.filters.getByRole('button', { name: /^Show [\d,]+ hackathons$/ });
    await expect(show).toBeVisible();
    await page.goBack();
    // A closed sheet slides off screen and turns inert, so nothing in it can be reached.
    await expect(finder.filters).toHaveAttribute('inert', '');
    await expect(page).toHaveURL(/localhost:4173\/$/);
  });

  for (const width of [320, 390]) {
    test(`nothing scrolls sideways at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const finder = new FinderPage(page);
      await finder.goto();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBe(0);
      // The detail panel too, once Dash has run along the quest route.
      const { dialog } = await finder.openDetails(finder.rows.first());
      await dialog.locator('.qr-full').scrollIntoViewIfNeeded();
      await expect(dialog.locator('.qr-full .dash')).not.toHaveClass(/is-running/);
      const inside = await dialog.evaluate((d) => d.scrollWidth - d.clientWidth);
      expect(inside).toBe(0);
    });
  }
});
