import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { newId } from '@brewlite/contracts';
import type { BrowserContext, Page, Route } from '@playwright/test';
import { lineKey } from '../../src/lib/cart/cart';
import {
  adminToken,
  api,
  createAccount,
  DOCKER,
  expect,
  PASSWORD,
  productDetail,
  publicMenu,
  resetRateLimits,
  signIn,
  staffProducts,
  staffToken,
  statusOf,
  trackOrder,
  userToken,
} from '../support';

/** Every customer state but the hero's four loads with the hero dismissed (handoff §3.6). */
export async function heroDismissed(context: BrowserContext, baseURL: string) {
  await context.addCookies([{ name: 'bl_hero', value: 'dismissed', url: baseURL }]);
}
/** `-vi` states set the language before load (handoff §3.5). */
export async function vietnamese(context: BrowserContext, baseURL: string) {
  await context.addCookies([{ name: 'bl_locale', value: 'vi', url: baseURL }]);
}

/** A seeded product by its English name — the screens draw the seeded menu as it is. */
export async function seeded(name: string) {
  const { products } = await publicMenu();
  const found = products.find((p) => p.name.en === name);
  if (!found) throw new Error(`the seed has no product named "${name}"`);
  return productDetail(found.id);
}

export interface LineSpec {
  /** A seeded product's English name. */
  product: string;
  size: string;
  /** Seeded topping names, English. */
  toppings?: string[];
  quantity?: number;
}

/**
 * Cart lines (`bl_cart`) exactly as a frame draws them: seeded products by name, in the frame's
 * size, with its toppings and quantity — so names, prices and the no-photo looks draw true.
 */
export async function cartLines(specs: LineSpec[]) {
  const { categories, products } = await publicMenu();
  const lines = [];
  for (const spec of specs) {
    const product = products.find((p) => p.name.en === spec.product);
    if (!product) throw new Error(`the seed has no product named "${spec.product}"`);
    const detail = await productDetail(product.id);
    const size = detail.sizes.find((s) => s.size === spec.size);
    if (!size) throw new Error(`${spec.product} has no size ${spec.size}`);
    const toppings = (spec.toppings ?? []).map((name) => {
      const t = detail.toppings.find((x) => x.name.en === name);
      if (!t) throw new Error(`${spec.product} offers no topping "${name}"`);
      return { id: t.id, name: t.name, priceVnd: t.priceVnd };
    });
    lines.push({
      key: lineKey(
        product.id,
        size.size,
        toppings.map((t) => t.id),
      ), // the app's own key
      productId: product.id,
      categoryId: product.categoryId,
      noPhoto:
        Math.max(
          0,
          categories.findIndex((c) => c.id === product.categoryId),
        ) % 5,
      name: product.name,
      imageUrl: product.imageUrl,
      size: size.size,
      ...(detail.sizes.length === 1 ? { oneSize: true } : {}), // as the product page writes it
      basePriceVnd: detail.basePriceVnd,
      sizeDeltaVnd: size.priceDeltaVnd,
      toppings,
      quantity: spec.quantity ?? 1,
    });
  }
  return JSON.stringify({ v: 1, lines });
}

/** `count` distinct lines from the seeded menu, the frame's lines first (the 20-line cart). */
/** `first`, then other seeded product × size lines up to `count`; never one in `avoid`. */
export async function fillCart(first: LineSpec[], count: number, avoid: LineSpec[] = []) {
  const { products } = await publicMenu();
  const taken = new Set([...first, ...avoid].map((l) => `${l.product}|${l.size}`));
  const rest: LineSpec[] = [];
  for (const p of products.filter((x) => !x.isSoldOut)) {
    const detail = await productDetail(p.id);
    for (const s of detail.sizes) {
      if (first.length + rest.length >= count) break;
      if (!taken.has(`${p.name.en}|${s.size}`)) rest.push({ product: p.name.en, size: s.size });
    }
  }
  return cartLines([...first, ...rest].slice(0, count));
}

/** Writes `bl_cart` once, before the app loads (an init script would rewrite it on every load). */
export async function withCart(page: Page, cart: string) {
  await page.goto('/offline');
  await page.evaluate((value) => localStorage.setItem('bl_cart', value), cart);
}

/** Every product switched off through the staff API; each put back as it was, whatever happens. */
export async function withAllSoldOut<T>(body: () => Promise<T>): Promise<T> {
  const token = await staffToken();
  const before = await staffProducts();
  const set = (id: string, isAvailable: boolean) =>
    api(`/staff/products/${id}/availability`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ isAvailable }),
    });
  for (const p of before) if (p.isAvailable) await set(p.id, false);
  try {
    return await body();
  } finally {
    for (const p of before) if (p.isAvailable) await set(p.id, true);
  }
}

/** A fixed test photo on one product (admin API), cleared afterwards whatever happens. */
export async function withPhoto<T>(productId: string, png: Buffer, body: () => Promise<T>) {
  const token = await adminToken();
  const gateway = process.env.E2E_GATEWAY_URL ?? 'http://localhost:23100/api/v1';
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'photo.png');
  const upload = await fetch(`${gateway}/admin/products/${productId}/image`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (upload.status !== 200) throw new Error(`photo upload answered ${upload.status}`);
  try {
    return await body();
  } finally {
    await api(`/admin/products/${productId}/image`, { method: 'DELETE', token });
  }
}

/**
 * Holds the page's 5-second timers — the toast's (`SHOW_FOR_MS`) and the cart's Undo row
 * (`UNDO_MS`) — so a row can check and draw them however long that takes. Only those: pausing the
 * page clock would also freeze axe's and the screenshot's own timers. Install before loading.
 */
export async function holdFiveSecondTimers(page: Page) {
  await page.addInitScript(() => {
    const original = window.setTimeout;
    window.setTimeout = ((handler: TimerHandler, delay?: number, ...args: unknown[]) =>
      delay === 5000 ? 0 : original(handler, delay, ...args)) as typeof window.setTimeout;
  });
}

/** The cart most checkout and order frames draw (D03, D06): 2 × the tea with two toppings, the coffee, the peach tea. */
export const FRAME_LINES: LineSpec[] = [
  {
    product: 'Brown sugar milk tea',
    size: 'M',
    toppings: ['Black tapioca pearls', 'Cheese foam'],
    quantity: 2,
  },
  { product: 'Iced milk coffee', size: 'S' },
  { product: 'Peach orange lemongrass tea', size: 'L', toppings: ['Peach slices'] },
];
/** The note the order frames draw. */
export const FRAME_NOTE = 'Ít đá, ít ngọt';

/** A fresh registered customer (never a seeded one — conventions §16.2), signed in on the page. */
export async function customer(page: Page, fullName?: string) {
  const { email } = await createAccount(undefined, fullName);
  const token = await userToken(email);
  await signIn(page, email, PASSWORD);
  await expect(page.getByRole('button', { name: 'account menu' })).toBeVisible();
  return { email, token };
}

/** `lines` as the API's order items. */
async function orderItems(lines: LineSpec[]) {
  const { lines: built } = JSON.parse(await cartLines(lines)) as {
    lines: { productId: string; size: string; toppings: { id: string }[]; quantity: number }[];
  };
  return built.map((l) => ({
    productId: l.productId,
    size: l.size,
    toppingIds: l.toppings.map((t) => t.id),
    qty: l.quantity,
  }));
}

export interface PlacedOrder {
  id: string;
  orderNo: string;
  expiresAt: string;
}

/** An order placed through the API — the frames' cart unless `lines` says otherwise. */
export async function placeOrder(
  token: string,
  options: { lines?: LineSpec[]; promoCode?: string; note?: string; pointsToRedeem?: number } = {},
): Promise<PlacedOrder> {
  const { lines = FRAME_LINES, ...rest } = options;
  const placed = await api<{ data: PlacedOrder; error?: { code?: string } }>('/orders', {
    method: 'POST',
    token,
    headers: { 'Idempotency-Key': newId() },
    body: JSON.stringify({ items: await orderItems(lines), ...rest }),
  });
  if (placed.status !== 201)
    throw new Error(`placing answered ${placed.status} ${placed.body?.error?.code ?? ''}`.trim());
  return placed.body.data;
}

/** Starts the order's payment (as the order page would); `null` when the provider is not the fake. */
export async function startPayment(token: string, orderId: string) {
  const { body } = await api<{ data: { id: string; provider: string } }>('/payments', {
    method: 'POST',
    token,
    headers: { 'Idempotency-Key': newId() },
    body: JSON.stringify({ orderId }),
  });
  return body.data?.provider === 'FAKE' ? body.data.id : null;
}

/**
 * Pays an order with the fake provider and waits for it to be `PAID`; `false` on Stripe. A paid
 * order is finished when the test ends (conventions §16.2) — only those: each finish signs the
 * staff account in, and the sign-in bucket holds ten.
 */
export async function payFake(token: string, orderId: string): Promise<boolean> {
  const paymentId = await startPayment(token, orderId);
  if (!paymentId) return false;
  trackOrder(orderId);
  await api(`/payments/${paymentId}/fake-confirm`, {
    method: 'POST',
    token,
    body: JSON.stringify({ outcome: 'SUCCEEDED' }),
  });
  await expect.poll(async () => (await statusOf(orderId, token)).status).toBe('PAID');
  return true;
}

/** Whether payments run on the fake provider — a throwaway customer starts one payment and cancels. */
export async function fakeProvider(): Promise<boolean> {
  resetRateLimits(); // runs before the test's own fresh buckets — after a failed row, they may be full
  const token = await userToken((await createAccount()).email);
  const order = await placeOrder(token, { lines: [{ product: 'Iced black coffee', size: 'S' }] });
  const fake = (await startPayment(token, order.id)) !== null;
  await api(`/orders/${order.id}/cancel`, { method: 'POST', token });
  return fake;
}

export const balanceOf = async (token: string) =>
  (await api<{ data: { balance: number } }>('/loyalty/me', { token })).body.data.balance;

/**
 * Earns exactly `points` the honest way (ADR 0035: one per ₫10,000 paid): one fake-paid order of
 * uncounted seeded drinks whose total lands in `[points × ₫10,000, + ₫9,999]`. Returns the paid
 * order's id, `false` on Stripe. `before` is the balance the customer already has.
 */
export async function earnPoints(
  token: string,
  points: number,
  before = 0,
): Promise<string | false> {
  const counted = new Set(
    (await staffProducts()).filter((p) => p.stockQty !== null).map((p) => p.id),
  );
  const { products } = await publicMenu();
  const candidates: { spec: LineSpec; unit: number }[] = [];
  for (const p of products.filter((x) => !x.isSoldOut && !counted.has(x.id))) {
    const detail = await productDetail(p.id);
    for (const s of detail.sizes)
      candidates.push({
        spec: { product: p.name.en, size: s.size },
        unit: detail.basePriceVnd + s.priceDeltaVnd,
      });
  }
  // Bounded subset sum: at most 20 distinct lines, 10 of each.
  const low = points * 10_000;
  const reach = new Map<number, LineSpec[]>([[0, []]]);
  let found: LineSpec[] | undefined;
  for (const { spec, unit } of candidates) {
    for (const [sum, picks] of [...reach]) {
      if (picks.length >= 20) continue;
      for (let qty = 1; qty <= 10 && sum + qty * unit < low + 10_000; qty++)
        if (!reach.has(sum + qty * unit))
          reach.set(sum + qty * unit, [...picks, { ...spec, quantity: qty }]);
    }
    found = [...reach].find(([sum]) => sum >= low)?.[1];
    if (found) break;
  }
  if (!found) throw new Error(`no seeded cart earns exactly ${points} points`);
  const order = await placeOrder(token, { lines: found });
  if (!(await payFake(token, order.id))) return false;
  await expect.poll(() => balanceOf(token)).toBe(before + points);
  return order.id;
}

/**
 * Holds every Server Action the page posts to `path` (they carry a `Next-Action` header) — a
 * pending state stays on screen; `only` narrows it to the posts whose body has that text. Release
 * with `page.unrouteAll({ behavior: 'ignoreErrors' })`, or with the returned `release`, which
 * aborts what was held: a held request left alone still reaches the server when the page closes,
 * and lands in the next row.
 */
export async function holdServerActions(page: Page, path: string, only?: string) {
  const held: Route[] = [];
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      const request = route.request();
      if (
        request.method() === 'POST' &&
        request.headers()['next-action'] &&
        (!only || request.postData()?.includes(only))
      ) {
        held.push(route); // never answered
        return;
      }
      await route.fallback();
    },
  );
  return async () => {
    for (const route of held.splice(0)) await route.abort().catch(() => undefined);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  };
}

/** Runs `docker compose exec -T <args>` from the repository root — the shared stack's containers. */
function compose(...args: string[]): string {
  const docker = DOCKER;
  if (!docker)
    throw new Error('docker not found — these rows reach the stack through its containers');
  return execFileSync(docker, ['compose', 'exec', '-T', ...args], {
    cwd: new URL('../../../..', import.meta.url).pathname,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/**
 * One statement in a service's database, its rows as `psql -At` prints them — for what no API
 * reaches: a frame's fixed dates and counts, and deleting what a row made (and only that).
 */
export const sql = (db: 'catalog' | 'identity' | 'ordering' | 'payment', statement: string) =>
  compose(
    'postgres',
    'psql',
    '-U',
    'brewlite',
    '-d',
    `brewlite_${db}`,
    '-v',
    'ON_ERROR_STOP=1',
    '-Atc',
    statement,
  ).trim();
const ordering = (statement: string) => sql('ordering', statement);

/**
 * Every seeded catalog id, read from the seed itself, so a new seeded row is protected without
 * anyone remembering these files. Throws rather than return a short list: a delete guarded by it
 * must never run without it.
 */
export function seededCatalogIds(): string[] {
  const ids = readFileSync(
    new URL('../../../../services/catalog/prisma/seed/ids.ts', import.meta.url),
    'utf8',
  ).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g);
  if (!ids || ids.length < 30)
    throw new Error('the seeded catalog ids were not found: nothing is deleted without them');
  return ids;
}

/** `id not in (<every seeded id>)` — the clause every permanent delete of catalog rows carries. */
export const notSeeded = () =>
  `id not in (${seededCatalogIds()
    .map((id) => `'${id}'`)
    .join(',')})`;
const orderIdOnly = (orderId: string) => {
  if (!/^[0-9a-f-]{36}$/.test(orderId)) throw new Error(`not an order id: ${orderId}`);
  return orderId;
};

/**
 * The expiry job, for real: the order's deadline moved into the past in the ordering database,
 * then `job:run orders-expire` once in the running ordering container (architecture §2.6).
 */
export function expireNow(orderId: string) {
  ordering(
    `update orders set expires_at = now() - interval '1 second' where id = '${orderIdOnly(orderId)}'`,
  );
  compose('ordering', 'node', 'dist/scripts/job-run.js', 'orders-expire');
}

/**
 * Paid `minutes` ago, as a board frame draws its wait chips: each order's `paid_at` moved back in
 * the ordering database — 5 s more, so the whole minute holds for the next 55 s.
 */
export function paidMinutesAgo(minutes: Record<string, number>) {
  ordering(
    Object.entries(minutes)
      .map(
        ([id, m]) =>
          `update orders set paid_at = now() - interval '${Math.trunc(m)} minutes 5 seconds' where id = '${orderIdOnly(id)}';`,
      )
      .join(' '),
  );
}
