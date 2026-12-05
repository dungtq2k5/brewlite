import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import {
  expect,
  test as base,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';

export const GATEWAY = process.env.E2E_GATEWAY_URL ?? 'http://localhost:23100/api/v1';

export const DOCKER = ['/usr/bin/docker', '/usr/local/bin/docker'].find((p) => existsSync(p));

/**
 * Every spec comes from one address — behind Caddy always the same one — and many sign in as the
 * same seeded admin, so the gateway's buckets fill across a suite: `AUTH` (10 per 15 minutes per
 * address), `PUBLIC_READ`, `SESSION`, and the per-user `ORDER_WRITE`, `PAYMENT` and
 * `AUTHENTICATED` (300 a minute — the admin specs spend it). Each test starts from empty buckets,
 * all of them: a list of names missed `AUTHENTICATED`, and the admin's calls late in the suite got
 * a 429 that read as a flaky test.
 */
export function resetRateLimits(): void {
  if (!DOCKER)
    throw new Error('docker not found — the specs reset the gateway rate limits through Redis');
  execFileSync(
    DOCKER,
    [
      'compose',
      'exec',
      '-T',
      'redis',
      'sh',
      '-c',
      "redis-cli --scan --pattern 'gw:rl:*' | xargs -r redis-cli del",
    ],
    { cwd: new URL('../../..', import.meta.url).pathname, stdio: 'ignore' },
  );
}

/** The orders this test placed (`placeOrderAsNewCustomer`, or `trackOrder`), finished when it ends. */
const placedThisTest: string[] = [];
export const trackOrder = (orderId: string) => void placedThisTest.push(orderId);

/** One raw V8 file for the merge (coverage-report.mjs) — none for an empty list. */
function writeBrowserCoverage(name: string, entries: unknown[]) {
  if (entries.length === 0) return;
  const dir = new URL('../coverage/raw/browser/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL(`${name}.json`, dir), JSON.stringify(entries));
}

export const test = base.extend<{
  freshBuckets: void;
  finishOrders: void;
  contextCoverage: void;
}>({
  freshBuckets: [
    // Playwright requires the destructuring pattern even when no fixture is used.
    // eslint-disable-next-line no-empty-pattern
    async ({}, run) => {
      resetRateLimits();
      await run();
    },
    { auto: true },
  ],
  // Conventions §16.2: a spec that pays for an order finishes it. The staff board shows at most
  // 100 orders, oldest first, so paid orders left behind push every new one off it. After the test
  // — pass or fail — so a board spec still sees its order during its assertions.
  // The coverage run records every context a test opens, not only the default page: a staff
  // tablet (`staffTablet`) and every `browser.newContext()` — their screens are tested, so they
  // count. `browser.newContext` is wrapped for the test's duration; each page starts recording
  // before `newPage()` returns (so before its first `goto`), and stops and writes before its context
  // closes — or at teardown, for a context the test left open. The default context is created
  // first (`context`), so it is never wrapped: the `page` fixture records it already.
  contextCoverage: [
    async ({ browser, context: _default }, run, testInfo) => {
      if (process.env.WEB_COVERAGE !== '1') return run();
      const open = new Set<BrowserContext>();
      // One start per page, shared: the `page` event fires inside `newPage()`, so both paths await
      // the same promise and `newPage()` returns only once recording has begun.
      const recording = new WeakMap<Page, Promise<void>>();
      let written = 0;
      const record = (page: Page) => {
        let started = recording.get(page);
        if (!started) {
          started = page.coverage.startJSCoverage({ resetOnNavigation: false });
          recording.set(page, started);
        }
        return started;
      };
      const collect = async (ctx: BrowserContext) => {
        if (!open.delete(ctx)) return;
        for (const page of ctx.pages()) {
          if (!recording.has(page) || page.isClosed()) continue;
          const entries = await page.coverage.stopJSCoverage().catch(() => []);
          writeBrowserCoverage(`${testInfo.testId}-ctx${++written}`, entries);
        }
      };
      const newContext = browser.newContext.bind(browser);
      browser.newContext = async (...args: Parameters<Browser['newContext']>) => {
        const ctx = await newContext(...args);
        open.add(ctx);
        const newPage = ctx.newPage.bind(ctx);
        ctx.newPage = async () => {
          const page = await newPage();
          await record(page);
          return page;
        };
        ctx.on('page', (page) => void record(page).catch(() => undefined)); // popups
        const close = ctx.close.bind(ctx);
        ctx.close = async (...closeArgs: Parameters<BrowserContext['close']>) => {
          await collect(ctx);
          return close(...closeArgs);
        };
        return ctx;
      };
      try {
        await run();
      } finally {
        delete (browser as { newContext?: unknown }).newContext; // back to the prototype's
        for (const ctx of [...open]) await collect(ctx);
      }
    },
    { auto: true },
  ],
  finishOrders: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, run) => {
      placedThisTest.length = 0;
      await run();
      // One counter sign-in for all of them: the sign-in limit is ten per address per 15 minutes.
      const orders = placedThisTest.splice(0);
      const token = orders.length > 0 ? await staffToken() : '';
      for (const orderId of orders) await finishOrder(orderId, token);
    },
    { auto: true },
  ],
  // Every spec is the Content-Security-Policy's test: a violation reported on any page, in the
  // console or as a `securitypolicyviolation` event, fails it.
  page: async ({ page }, run, testInfo) => {
    // The coverage run (`WEB_COVERAGE=1`): the browser's V8 coverage of every page this test
    // opened, one raw file per test, merged with the server's and Vitest's by coverage-report.mjs.
    if (process.env.WEB_COVERAGE === '1') {
      await page.coverage.startJSCoverage({ resetOnNavigation: false });
    }
    const violations: string[] = [];
    page.on('console', (message) => {
      const text = message.text();
      if (/Content[- ]Security[- ]Policy|CSP-VIOLATION/i.test(text)) violations.push(text);
    });
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (event) =>
        console.error(`CSP-VIOLATION ${event.violatedDirective} ${event.blockedURI}`),
      );
    });
    await run(page);
    if (process.env.WEB_COVERAGE === '1') {
      // A test that browses only in its own contexts (a staff tablet) leaves this page blank: no file.
      writeBrowserCoverage(testInfo.testId, await page.coverage.stopJSCoverage());
    }
    expect(violations, 'Content-Security-Policy violations').toEqual([]);
  },
});
export { expect };

export const PASSWORD = 'Passw0rd!23';

export function seedPassword(): string {
  const value = process.env.SEED_ACCOUNT_PASSWORD;
  if (!value) throw new Error('set SEED_ACCOUNT_PASSWORD to the password the dev seed used');
  return value;
}

export const newEmail = () => `e2e-${crypto.randomUUID()}@example.com`;

/** Registers through the form and waits until the customer header shows. */
export async function register(page: Page, email = newEmail(), fullName = 'Lan Anh') {
  await page.goto('/register');
  await page.getByLabel('Full name').fill(fullName);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('button', { name: 'account menu' })).toBeVisible();
  return { email, password: PASSWORD, fullName };
}

export async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

/** A direct call to the gateway — setup only (an account to lock, an admin token). */
export async function api<T = unknown>(path: string, init: RequestInit & { token?: string } = {}) {
  const { token, ...rest } = init;
  const response = await fetch(`${GATEWAY}${path}`, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(rest.headers as Record<string, string> | undefined),
    },
  });
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : undefined) as T };
}

export const adminToken = () => tokenFor('admin@brewlite.test');

export async function createAccount(email = newEmail(), fullName = 'Lan Anh') {
  const { body } = await api<{ data: { user: { id: string } } }>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password: PASSWORD, fullName }),
  });
  return { email, id: body.data.user.id };
}

/** A stored cart (`{ v: 1, lines }`) for specs that need one without clicking through the menu. */
export function storedCart(lines: { productId: string; quantity: number; name?: string }[]) {
  return JSON.stringify({
    v: 1,
    lines: lines.map(({ productId, quantity, name = 'Test drink' }) => ({
      key: `${productId}|S|`,
      productId,
      categoryId: 'c',
      noPhoto: 0,
      name: { en: name, vi: name },
      imageUrl: null,
      size: 'S',
      basePriceVnd: 29_000,
      sizeDeltaVnd: 0,
      toppings: [],
      quantity,
    })),
  });
}

// A seeded account's token, reused for ten minutes (it lives fifteen): the sign-in limit is ten
// per address per 15 minutes, and a whole run's helpers sign the counter and the admin in far
// more often than that. Per worker process.
const tokens = new Map<string, { token: string; at: number }>();
const TOKEN_REUSE_MS = 10 * 60_000;

async function tokenFor(email: string): Promise<string> {
  const kept = tokens.get(email);
  if (kept && Date.now() - kept.at < TOKEN_REUSE_MS) return kept.token;
  const { status, body } = await api<{ data?: { accessToken: string } }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: seedPassword() }),
  });
  if (!body?.data) throw new Error(`sign-in as ${email}: ${status} ${JSON.stringify(body)}`);
  tokens.set(email, { token: body.data.accessToken, at: Date.now() });
  return body.data.accessToken;
}

export const staffToken = () => tokenFor('staff@brewlite.test');

/** The public menu, as the API serves it — what the page must show, in the order it must show it. */
export async function publicMenu() {
  const categories = await api<{ data: { id: string; name: { en: string; vi: string } }[] }>(
    '/categories',
  );
  const products = await api<{
    data: {
      id: string;
      categoryId: string;
      name: { en: string; vi: string };
      fromPriceVnd: number;
      isSoldOut: boolean;
      imageUrl: string | null;
    }[];
  }>('/products');
  return { categories: categories.body.data, products: products.body.data };
}

export interface ProductDetail {
  id: string;
  name: { en: string; vi: string };
  basePriceVnd: number;
  isSoldOut: boolean;
  sizes: { size: string; priceDeltaVnd: number }[];
  toppings: { id: string; name: { en: string; vi: string }; priceVnd: number }[];
  maxToppings: number;
}

export async function productDetail(id: string): Promise<ProductDetail> {
  const { body } = await api<{ data: ProductDetail }>(`/products/${id}`);
  return body.data;
}

/** Run `body` with a product made unavailable, and put it back whatever happens. */
export async function withSoldOut<T>(productId: string, body: () => Promise<T>): Promise<T> {
  const token = await staffToken();
  const set = (isAvailable: boolean) =>
    api(`/staff/products/${productId}/availability`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ isAvailable }),
    });
  await set(false);
  try {
    return await body();
  } finally {
    await set(true);
  }
}

/** The money format of the English UI: `₫71,000`. */
export const vnd = (amount: number) => `₫${amount.toLocaleString('en-US')}`;

/** The page's scroll position once a smooth scroll has stopped moving. */
export async function settledScrollY(page: Page): Promise<number> {
  let last = -1;
  await expect
    .poll(
      async () => {
        const now = await page.evaluate(() => Math.round(window.scrollY));
        const still = now === last;
        last = now;
        return still;
      },
      { intervals: [150] },
    )
    .toBe(true);
  return last;
}

export interface PickOptions {
  /** Size codes the product must offer, e.g. `['S', 'L']`. */
  sizes?: string[];
  /** At least this many sizes, whichever they are. */
  minSizes?: number;
  /** At least this many toppings on offer. */
  toppings?: number;
  /** Product ids to leave out — for a second, different product. */
  skip?: string[];
}

/**
 * A product that is on sale and has what the test needs, **picked from the API** — never by name.
 * The seed switches some products and toppings off on purpose, so a spec that named one would break.
 */
export async function pickProduct({
  sizes = [],
  minSizes = 0,
  toppings = 0,
  skip = [],
}: PickOptions = {}) {
  const { products } = await publicMenu();
  for (const candidate of products) {
    if (candidate.isSoldOut || skip.includes(candidate.id)) continue;
    const detail = await productDetail(candidate.id);
    const offers = (size: string) => detail.sizes.some((s) => s.size === size);
    if (
      detail.isSoldOut ||
      !sizes.every(offers) ||
      detail.sizes.length < minSizes ||
      detail.toppings.length < toppings
    ) {
      continue;
    }
    return detail;
  }
  throw new Error(`no product on sale offers ${JSON.stringify({ sizes, minSizes, toppings })}`);
}

/** Adds a drink (smallest size, no toppings) from its product page — a picked one unless a product is given. */
export async function addDrink(page: Page, product?: ProductDetail) {
  const chosen = product ?? (await pickProduct());
  await page.goto(`/products/${chosen.id}`);
  await page.getByRole('button', { name: /^Add to cart/ }).click();
  await expect(page).toHaveURL(/\/$/);
  return chosen;
}

/**
 * A new customer with a drink in the cart who taps *Place order*: ends on `/orders/[id]`, and
 * returns that id. (The order page starts the payment by itself on arrival.)
 */
export async function placeOrderAsNewCustomer(page: Page, product?: ProductDetail) {
  const account = await register(page);
  const chosen = await addDrink(page, product);
  await page.goto('/checkout');
  await page.getByRole('button', { name: /^Place order/ }).click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
  const orderId = page.url().split('/').pop()!;
  trackOrder(orderId);
  return { ...account, orderId, product: chosen };
}

/**
 * Moves an order off the staff board — `PREPARING` → `READY` → `COMPLETED` through the staff API,
 * as the seeded staff account (the one account specs may *use* for this: it changes no seeded
 * account). A step already taken, or an order that never left `PENDING` or was cancelled, answers
 * `INVALID_STATE`, which is fine; anything else fails the test.
 */
export async function finishOrder(orderId: string, token?: string) {
  token ??= await staffToken();
  for (const to of ['PREPARING', 'READY', 'COMPLETED'] as const) {
    const { status, body } = await api<{ error?: { code: string } }>(
      `/staff/orders/${orderId}/status`,
      { method: 'POST', token, body: JSON.stringify({ to }) },
    );
    if (status !== 200 && body?.error?.code !== 'INVALID_STATE') {
      throw new Error(`finishOrder(${orderId}) → ${to}: ${status} ${JSON.stringify(body)}`);
    }
  }
}

/** A customer's access token — setup only. */
export async function userToken(email: string, password = PASSWORD): Promise<string> {
  const { body } = await api<{ data: { accessToken: string } }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  return body.data.accessToken;
}

/** The counter moving an order along (`PREPARING` → `READY` → `COMPLETED`). */
export async function advance(orderId: string, to: 'PREPARING' | 'READY' | 'COMPLETED') {
  const { status } = await api(`/staff/orders/${orderId}/status`, {
    method: 'POST',
    token: await staffToken(),
    body: JSON.stringify({ to }),
  });
  expect(status).toBe(200);
}

/**
 * Whether the payment service is the fake provider — the payment specs only make sense then.
 * Waits for the frame to settle on one provider (the page starts the payment by itself).
 */
export async function fakeProviderIsOn(page: Page): Promise<boolean> {
  const fake = page.getByRole('button', { name: 'Simulate success' });
  const other = page.getByText(/Secure · Stripe|unavailable right now|aren.t set up/).first();
  await fake.or(other).waitFor({ timeout: 15_000 });
  return fake.isVisible();
}

/** The customer pays the open order with the fake provider and waits for the page to say so. */
export async function payWithFake(page: Page) {
  await page.getByRole('button', { name: 'Simulate success' }).click();
  await expect(page.getByRole('heading', { name: 'Paid — we’ve got it.' })).toBeVisible();
}

/** `1042` of the order the page shows — the ticket's accessible name is *Order 1042*. */
export async function orderNoOn(page: Page): Promise<string> {
  const label = await page
    .getByRole('img', { name: /^Order \d+$/ })
    .first()
    .getAttribute('aria-label');
  return label!.replace('Order ', '');
}

/** An order's status as the customer's API says it. */
export async function statusOf(orderId: string, token: string) {
  const { body } = await api<{
    data: { status: string; cancelNote: string | null; refundStatus: string };
  }>(`/orders/${orderId}`, { token });
  return body.data;
}

export interface StaffProduct {
  id: string;
  name: { en: string; vi: string };
  isAvailable: boolean;
  stockQty: number | null;
  version: number;
}

/** A product the counter has switched on — picked, not named (the seed turns some off on purpose). */
export async function pickStaffProduct(skip: string[] = []): Promise<StaffProduct> {
  const found = (await staffProducts()).find((p) => p.isAvailable && !skip.includes(p.id));
  if (!found) throw new Error('no available product');
  return found;
}

export async function staffProducts(): Promise<StaffProduct[]> {
  const { body } = await api<{ data: StaffProduct[] }>('/staff/products', {
    token: await staffToken(),
  });
  return body.data;
}

/** Puts a product's stock and availability back as it was found — call from `finally`. */
export async function restoreProduct(original: StaffProduct) {
  const token = await staffToken();
  const [now] = (await staffProducts()).filter((p) => p.id === original.id);
  await api(`/staff/products/${original.id}/stock`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ stockQty: original.stockQty, expectedVersion: now!.version }),
  });
  await api(`/staff/products/${original.id}/availability`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ isAvailable: original.isAvailable }),
  });
}

/** A second, tablet-sized browser context signed in as `staff@` — the other tablet. */
export async function staffTablet(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  const page = await context.newPage();
  await signIn(page, 'staff@brewlite.test', seedPassword());
  await expect(page.getByRole('button', { name: 'account menu' })).toBeVisible();
  await page.goto('/staff');
  await expect(page.getByRole('heading', { name: 'Orders board' })).toBeVisible();
  return { context, page };
}

/** Sets a product's count through the API (`null` = not counted), whatever its current version. */
export async function setStock(productId: string, stockQty: number | null) {
  const current = (await staffProducts()).find((p) => p.id === productId)!;
  await api(`/staff/products/${productId}/stock`, {
    method: 'PATCH',
    token: await staffToken(),
    body: JSON.stringify({ stockQty, expectedVersion: current.version }),
  });
}

/**
 * Runs `body` with a product that allows `count` toppings **all switched on**. The seed leaves some
 * toppings off on purpose, so no product shows four of them; this switches the missing ones on
 * through the counter's API and puts each back in `finally`.
 */
export async function withToppingsOn<T>(
  count: number,
  body: (product: ProductDetail) => Promise<T>,
): Promise<T> {
  const token = await staffToken();
  const admin = await adminToken();
  const toppings = (
    await api<{ data: { id: string; isAvailable: boolean }[] }>('/staff/toppings', { token })
  ).body.data;
  const available = new Map(toppings.map((t) => [t.id, t.isAvailable]));
  const listed = (
    await api<{ data: { id: string }[] }>('/admin/products?pageSize=100', { token: admin })
  ).body.data;
  for (const { id } of listed) {
    const { body: one } = await api<{ data: { toppingIds: string[]; deletedAt: string | null } }>(
      `/admin/products/${id}`,
      { token: admin },
    );
    const allowed = one.data.toppingIds.filter((t) => available.has(t));
    if (one.data.deletedAt || allowed.length < count) continue;
    const toggled = allowed
      .filter((t) => !available.get(t))
      .slice(0, Math.max(0, count - allowed.filter((t) => available.get(t)).length));
    const set = (topping: string, isAvailable: boolean) =>
      api(`/staff/toppings/${topping}/availability`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ isAvailable }),
      });
    try {
      for (const t of toggled) await set(t, true);
      const detail = await productDetail(id);
      if (detail.isSoldOut) continue;
      return await body(detail);
    } finally {
      for (const t of toggled) await set(t, false);
    }
  }
  throw new Error(`no product allows ${count} toppings`);
}
