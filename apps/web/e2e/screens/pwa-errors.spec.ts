import type { Page } from '@playwright/test';
import { expect, test } from '../support';
import { cartLines, FRAME_LINES, heroDismissed, vietnamese, withCart } from './data';
import { look } from './look';

// The service worker is what these specs test: allowed here (blocked for the rest, playwright.config.ts).
test.use({ serviceWorkers: 'allow' });

// PWA and errors (D01). Each row follows its frame's *Reach* annotation. The suite runs against
// the production build, so the service worker is the real one.
test.beforeEach(async ({ page, baseURL }) => {
  await page.addInitScript(() => localStorage.setItem('bl_install_dismissed', '1'));
  await heroDismissed(page.context(), baseURL!);
});

/** The worker installed and controlling the page, then the network gone, then a navigation. */
async function offline(page: Page, body: () => Promise<void>) {
  await page.goto('/');
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    if (!registration.active) throw new Error('no active worker');
  });
  await page.reload(); // the worker claims the page on activation; the next navigation goes through it
  await page.context().setOffline(true);
  try {
    await page.goto('/');
    await body();
  } finally {
    await page.context().setOffline(false);
  }
}

test('pwa-offline', async ({ page }) => {
  await offline(page, async () => {
    await expect(page.getByRole('heading', { level: 1, name: 'You’re offline' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await look(page, 'pwa-offline');
  });
});

test('pwa-offline-vi', async ({ page, baseURL }) => {
  await vietnamese(page.context(), baseURL!);
  await offline(page, async () => {
    await expect(
      page.getByRole('heading', { level: 1, name: 'Bạn đang mất kết nối' }),
    ).toBeVisible();
    await look(page, 'pwa-offline-vi');
  });
});

test('error-not-found', async ({ page }) => {
  // The frame's header counts three items in the cart.
  await withCart(page, await cartLines(FRAME_LINES.map((l) => ({ ...l, quantity: 1 }))));
  await page.goto('/nope');
  await expect(
    page.getByRole('heading', { level: 1, name: 'This page isn’t on the menu' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to menu' }).last()).toBeVisible();
  await look(page, 'error-not-found');
});
