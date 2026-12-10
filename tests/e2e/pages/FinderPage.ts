import { expect, type Locator, type Page } from '@playwright/test';

export class FinderPage {
  readonly page: Page;
  readonly board: Locator;
  readonly rows: Locator;
  readonly filters: Locator;
  readonly questLogButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.board = page.getByRole('main');
    this.rows = this.board.getByRole('article');
    this.filters = page.getByRole('complementary', { name: 'Filters' });
    this.questLogButton = page.getByRole('button', { name: /^Quest log: rank/ });
  }

  async goto() {
    await this.page.goto('/');
    await expect(this.rows.first()).toBeVisible();
  }

  /** The filtered result count: the final value, not the number mid-tween. */
  async count(): Promise<number> {
    const strong = this.board.locator('p.count strong');
    await expect(strong).toHaveAttribute('data-value', /\d+/);
    return Number(await strong.getAttribute('data-value'));
  }

  title(row: Locator) {
    return row.getByRole('heading', { level: 3 });
  }

  async openDetails(row: Locator) {
    const name = await this.title(row).innerText();
    await this.title(row).getByRole('button').click();
    const dialog = this.page.getByRole('dialog', { name });
    await expect(dialog).toBeVisible();
    return { dialog, name };
  }
}
