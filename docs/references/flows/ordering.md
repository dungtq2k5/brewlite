# Flow — from cart to placed order

**How a cart in the browser becomes a `PENDING` order with its stock held.** The browser's numbers are only a preview. The server prices everything, reserves stock in catalog, and writes the order once, however often the button is tapped.

[ADR 0018](../../decisions/0018-stock-is-reserved-at-order-creation-under-optimistic-locking.md) · [ADR 0019](../../decisions/0019-order-status-changes-only-through-the-state-machine.md) · [ADR 0020](../../decisions/0020-idempotency-keys-are-enforced-by-a-unique-constraint.md) · [ADR 0035](../../decisions/0035-points-are-spent-after-the-promotion-and-come-back-whole-but-a-reversal-never-goes-below-zero.md)

Paying for the order is the next flow, [payment](./payment.md).

---

## 1. The cart, and the quote

- **The cart belongs to the browser.** It is a React context persisted to `localStorage` under `CART_STORAGE_KEY` (`bl_cart`). It holds lines (product, size, toppings, quantity) and a price snapshot for the preview, computed by `computeUnitPrice`, the same function catalog uses.
- **Checkout shows the server's quote, never the preview.** The quote (`POST /orders/quote`, `OrdersService.quote`) prices the lines through `catalog.PriceItems` and applies a promo code and points. It writes nothing.
- **A line that can't be sold refuses the quote.** `MenuService.priceItems` throws the first refusal it finds: `PRODUCT_UNAVAILABLE` (listing every such product), else `OPTION_INVALID` (the first bad line), else `OUT_OF_STOCK` (listing every short product). Points asked for in a quote are clipped to what may be spent, never refused.
- A guest who taps *Checkout* signs in first and comes back to the same cart (see [sign-in](./sign-in.md)).

## 2. Placing the order

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser (CheckoutView)
  participant W as Web server (Server Action)
  participant G as Gateway
  participant O as ordering
  participant C as catalog
  B->>W: placeOrder(lines, code, points, note, key)
  W->>G: POST /orders + Idempotency-Key
  G->>O: PlaceOrder
  O->>O: (user, key) seen? same body → return it · different body → 422
  O->>C: PriceItems(lines)
  C-->>O: priced lines and subtotal, or a refusal
  O->>O: read-only checks: promotions.evaluate, points balance
  O->>C: ReserveStock(orderId, lines)
  C-->>O: HELD reservations, or a refusal
  O->>O: one transaction: lock and count the promo, lock the balance, compute totals, insert the order and its lines, history null → PENDING, spend the points
  alt anything fails after the reservation
    O->>C: ReleaseStock(orderId) (best effort)
  end
  O-->>W: 201 the order (or 200 the earlier one)
  W-->>B: the order
  B->>B: markPlaced(order.id), router.push(/orders/[id])
```

**The idempotency key** is a UUIDv7 the browser makes once per **intent**: the lines, promo code, points and note. Tapping again with the same intent reuses the key, and so does a retry after `STOCK_CONTENDED`. A **unique constraint** on (user, key) enforces it (`orders_user_idempotency_key`), so it holds across retries, replicas and restarts. When two requests with one key race, the loser hits the constraint (`P2002`). It **first releases its own reservation**, then returns the winner's order with `200`.

**Before reserving**, only read-only checks run: the promo code (`promotions.evaluate`) and the points balance (`POINTS_INSUFFICIENT`).

**Inside the transaction, in this order:** the promotion is locked and re-checked, and its use counted (`evaluateLocked`); the points balance is locked and checked again (`lockedBalance`); the totals are computed (subtotal − promotion discount − points discount, in whole đồng); the order is inserted `PENDING` with its lines; the history row `null → PENDING` is written; then the points are spent (`loyalty.spend`).

**Totals have a floor and a ceiling** (`assertTotalChecks`). The discount never takes the total below `MIN_PAYABLE_VND`. A subtotal already below it is refused as `ORDER_TOTAL_TOO_LOW`, and a total above `MAX_ORDER_TOTAL_VND` as `ORDER_TOTAL_TOO_HIGH`.

**Stock** is reserved in catalog under optimistic locking, all lines or none. After `STOCK_RESERVE_MAX_RETRIES` lost races it refuses `STOCK_CONTENDED`, and the page shows *Busy right now* and keeps the key. `ReserveStock` is **idempotent per order id**: a retry returns the rows it already made and never takes stock twice. `PriceItems` runs a read-only stock check first so the quote can refuse early, but **`ReserveStock` is the authority**: stock can change between the two calls.

**What the order snapshots:** each line keeps the product's names in both languages, its size, its toppings and every price at the moment of ordering. A later menu change never re-prices it.

**Placing emits no event.** The first event of an order's life is its first transition, usually `PENDING → PAID`.

**Every refusal placing can give:** `IDEMPOTENCY_KEY_REQUIRED`, `IDEMPOTENCY_KEY_REUSED`, `PRODUCT_UNAVAILABLE`, `OPTION_INVALID`, `OUT_OF_STOCK`, `STOCK_CONTENDED`, `PROMO_CODE_INVALID`, `POINTS_INSUFFICIENT`, `ORDER_TOTAL_TOO_LOW`, `ORDER_TOTAL_TOO_HIGH`. If catalog is unreachable, `503 UPSTREAM_UNAVAILABLE`; if it is too slow, `504 UPSTREAM_TIMEOUT` (`rethrowCatalogError`).

## 3. The reservation's lifecycle

| Order goes | Reservation | Done by |
| :---- | :---- | :---- |
| placed | `HELD` | `StockService.reserveStock`, called by ordering |
| `PAID` | confirmed | catalog's `OrderStatusConsumer`, on `ordering.order.status_changed` |
| `CANCELLED` (customer, staff, expiry) | released, stock returned | the same consumer |
| never written (placing failed after reserving) | released | `ReleaseStock`, or the orphan sweep |

**`ReleaseStock` after a failed reservation** runs only when the call timed out (`DEADLINE_EXCEEDED`): the reservation may have committed anyway. A channel that never connected (`UNAVAILABLE`) reached nothing, so nothing is released.

**The orphan sweep** (`ReservationsReleaseOrphansJob`, every 15 minutes) looks at orders with `HELD` rows older than `RESERVATION_ORPHAN_TTL_MS` and asks ordering for each (`GetOrderStatus`). Not found or `CANCELLED` → release. **`PAID` or later → confirm.** `PENDING` or `PAYMENT_FAILED` → left alone: an unpaid order holds its stock by design until `OrdersExpireJob` cancels it. If ordering doesn't answer, the row is skipped until the next run. The sweep also deletes released rows older than 30 days.

---

## 4. Edge cases

| Situation | What happens | Why |
| :---- | :---- | :---- |
| Double tap | one order; the second request returns it | the unique (user, key) constraint |
| Double tap on the last unit | the second request may refuse `OUT_OF_STOCK` before it reaches the constraint | each request reserves under its own order id first; the button's `placing` guard makes this rare |
| Same key, different cart | `422 IDEMPOTENCY_KEY_REUSED` | a key names one intent |
| Two customers, the last cold brew | one reservation wins; the other gets `OUT_OF_STOCK` | optimistic locking in `reserveStock` |
| Lost reservation races, many times | `STOCK_CONTENDED`; the page keeps the key | retrying later may succeed |
| `ReserveStock` times out | the order is refused **and** `ReleaseStock` is called | the reservation may have committed anyway |
| A promo code used up between quote and place | refused at place | the promotion is locked and re-checked inside the transaction |
| Points spent elsewhere meanwhile | refused (`POINTS_INSUFFICIENT`) | checked before reserving, and again under the lock |
| catalog down, or too slow | `503 UPSTREAM_UNAVAILABLE`, or `504 UPSTREAM_TIMEOUT` | an order cannot exist without authoritative prices |

## 5. When it misbehaves — where to look first

| Symptom | Look at |
| :---- | :---- |
| Stock stays held, and an order exists | expected while it's unpaid: the order's `expires_at`, then `OrdersExpireJob` |
| Stock stays held, and no order exists | `HELD` rows in catalog's reservations; the orphan sweep waits `RESERVATION_ORPHAN_TTL_MS` before releasing |
| Two orders from one tap | the browser made a new key for an unchanged intent |
| The checkout total differs from the cart | expected: the cart is a preview; read the quote |
| `OUT_OF_STOCK` names only one product | usually it comes from `MenuService.priceItems`, which names every short product; `reserveStock` reports an unavailable product as `PRODUCT_UNAVAILABLE` |
| A cart emptied too early or never | `placedOrderId` in `bl_cart`; any edit drops the mark (`withLines`), and only a matching id empties it (`clearIfPlaced`) |
