# Flow — an order, from paid to collected (or cancelled)

**Every status an order can be in, who may move it, and what each move sets off.** One table of allowed moves, one function that answers "may this move happen", and an event for every move.

[ADR 0019](../../decisions/0019-order-status-changes-only-through-the-state-machine.md) · [ADR 0035](../../decisions/0035-points-are-spent-after-the-promotion-and-come-back-whole-but-a-reversal-never-goes-below-zero.md) · [ADR 0006](../../decisions/0006-events-leave-through-a-transactional-outbox.md)

How an order is placed is [ordering](./ordering.md); how it gets paid is [payment](./payment.md).

---

## 1. The state machine

```mermaid
stateDiagram-v2
  [*] --> PENDING: placed
  PENDING --> PAID: payment succeeded
  PENDING --> PAYMENT_FAILED: payment failed or expired
  PAYMENT_FAILED --> PENDING: customer tries again
  PENDING --> CANCELLED: customer, or past expires_at
  PAYMENT_FAILED --> CANCELLED: customer, or past expires_at
  PAID --> PREPARING: staff
  PAID --> CANCELLED: staff (refunded)
  PREPARING --> READY: staff
  READY --> COMPLETED: staff
  COMPLETED --> [*]
  CANCELLED --> [*]
```

`ORDER_TRANSITIONS` in `packages/contracts` is the single encoding, and `canTransition` is the one question it answers. `OrdersService.transition` reads the order, asserts the move (`assertTransition`), then writes with a **conditional update on the status it read**, so two racing moves cannot both succeed. Any other move is refused as `409 INVALID_STATE`. An order outside the caller's scope (someone else's) is `404 RESOURCE_NOT_FOUND`.

**Who may ask for which move is narrower than the table.** The customer's cancel (`cancelOrder`) passes `transition()` the statuses it may leave (`CUSTOMER_CANCELLABLE`: `PENDING`, `PAYMENT_FAILED`), checked after the ownership read: a paid order is `409 INVALID_STATE`, someone else's is still `404`. Staff advance only to `PREPARING`, `READY` or `COMPLETED` (the gateway's `advanceStatusSchema`), and cancel only a `PAID` order (`cancelPaid` checks first). Only payment's events produce `PAID` and `PAYMENT_FAILED`.

**Moves absent on purpose:**

- **A `PREPARING` order cannot be cancelled.** The drink is being made.
- **A customer cannot cancel a paid order.** They ask at the counter, where staff can. The table allows `PAID → CANCELLED` for staff, so the customer's cancel narrows it (`CUSTOMER_CANCELLABLE`). The page shows *This order can't be cancelled any more.* and re-reads, for a payment that lands between render and tap.
- **Nothing leaves `COMPLETED` or `CANCELLED`.** A refund changes `refund_status`, never the status.

Every move records who made it and when (`order_status_history`). That history is what the tracking page shows.

## 2. Each move, and what it sets off

| Move | Started by | In the same transaction | After the event |
| :---- | :---- | :---- | :---- |
| `PENDING → PAID` | payment's success event | points earned | catalog confirms the stock; the browser updates and empties the cart that placed it |
| `PENDING → PAYMENT_FAILED` | payment's failure event | — | the browser updates; the cart is kept |
| `PAYMENT_FAILED → PENDING` | *Try again* (`BeginPayment`) | `expires_at` raised | the browser updates |
| `PENDING`/`PAYMENT_FAILED → CANCELLED` | the customer, or `OrdersExpireJob` | promo use given back, points returned whole | catalog releases the stock |
| `PAID → PREPARING → READY → COMPLETED` | staff, on the board | — | the board and the tracking page update |
| `PAID → CANCELLED` | staff, with a reason | points earned reversed, points spent returned, promo use given back, `refund_status` `PENDING` | catalog releases the stock; payment refunds (§4) |

Each row writes one `ordering.order.status_changed` outbox row, published by the relay (see [live-updates](./live-updates.md)).

## 3. Unpaid orders expire

`OrdersExpireJob` (`orders-expire`, every minute, through BullMQ) cancels `PENDING` and `PAYMENT_FAILED` orders past `expires_at`, which placing sets from `ORDER_UNPAID_TTL_MS`. **The deadline is inside the conditional update**, not only in the job's select. A payment that starts in the same second raises `expires_at` first, and the tick's update then matches nothing (see [payment](./payment.md) §1).

BullMQ registers one scheduler with a stable id, so every replica registers the same schedule and only one runs each tick. One order failing to cancel doesn't stop the rest. Losing the race to a payment (`INVALID_STATE`, `RESOURCE_NOT_FOUND`) is expected and logged at debug; any other failure is a warning (*order … could not be expired*). Either way the next tick reconsiders it. `pnpm --filter @brewlite/ordering job:run orders-expire` runs it once by hand, after a build.

## 4. Staff cancel a paid order

```mermaid
sequenceDiagram
  autonumber
  participant St as Staff board
  participant G as Gateway
  participant O as ordering
  participant N as JetStream
  participant C as catalog
  participant Pay as payment
  participant S as Stripe
  St->>G: POST /staff/orders/:id/cancel {reason}
  G->>O: CancelPaid (permission order.cancel.paid)
  O->>O: check PAID, then one transaction: PAID → CANCELLED, points reversed and returned, promo use −1, refund_status PENDING, outbox row
  O--)N: ordering.order.status_changed {from PAID, to CANCELLED, paymentId}
  N--)C: OrderStatusConsumer: reservations released, stock returned
  N--)Pay: OrderCancelledConsumer → RefundService
  Pay->>Pay: insert the refund PENDING (one per payment), commit
  Pay->>S: refund (idempotency key = refund id)
  alt Stripe answers with a final status
    Pay->>Pay: applyOutcome: SUCCEEDED or FAILED + outbox row
  else Stripe answers pending
    S->>Pay: later, the refund.updated webhook → applyOutcome
  end
  Pay--)O: payment.refund.succeeded → refund_status REFUNDED
```

- **The refund row is committed before Stripe is called.** A redelivered cancel finds the row (it is unique per payment) instead of refunding twice.
- **A failed refund** sets `refund_status` to `FAILED`. An admin resolves it in Stripe.
- **When the refund can't even start:** a payment that isn't `SUCCEEDED`, or an event with no `paymentId`, is a `PoisonMessage`, dead-lettered at once. A Stripe call that throws is retried with backoff up to 10 deliveries, then dead-lettered; the refund row and `refund_status` stay `PENDING`.
- On ordering's side, `PaymentRefundSucceededConsumer` and `PaymentRefundFailedConsumer` apply the outcome (`applyRefundOutcome`), only where `refund_status` is still `PENDING`.
- **Reversing points** removes only what the balance still holds. Points already spent are forgiven, and a balance never goes negative.

## 5. The board's undo window

On the staff board, *Ready* and *Collected* can be taken back for `UNDO_MS` (5 seconds). **The move is held in the browser until the window ends**, so there is nothing to undo on the server. It is sent early when staff take any other action (`sendPending`), and when the tab is hidden, closed or left. *Start* (`PREPARING`) is sent at once. The board keeps held moves as local state over the server's data, so a re-read from an event never undoes them.

---

## 6. Edge cases

| Situation | What happens | Why |
| :---- | :---- | :---- |
| Two staff tap the same order | one move wins, the other is `409 INVALID_STATE` | conditional update on the current status |
| Staff try to cancel a `PREPARING` order | refused | the drink is being made |
| Expiry and a new payment in the same second | whichever commits first wins | both use the same condition |
| A paid order is cancelled, then a stale success event arrives | the order doesn't change; `rejectPayment` asks for a refund, and payment finds the refund already made | the unique refund row |
| A refund outcome arrives twice | nothing changes the second time | both sides apply an outcome only from `PENDING` |
| A success event for a `PAYMENT_FAILED` order | refused by the state machine; redelivered, then dead-lettered | not reachable in practice: only a final failure (`async_payment_failed`, `expired`) moves an order there, and `BeginPayment` moves it back to `PENDING` before any new payment |
| A customer spent the points a cancelled order earned | the reversal stops at zero | ADR 0035 |

## 7. When it misbehaves — where to look first

| Symptom | Look at |
| :---- | :---- |
| A move is refused that should be allowed | `ORDER_TRANSITIONS` and the order's current status: the board may be stale |
| Unpaid orders never expire | `orders-expire` in BullMQ: is Redis up, and is ordering's worker running? Then the job's warnings: one order's failure doesn't stop the rest |
| `HELD` stock with no order | catalog's `reservations-release-orphans`, the backstop for a failed placement (see [ordering](./ordering.md)) |
| Cancelled, stock not returned | catalog's `OrderStatusConsumer` redeliveries, then the `DLQ` stream |
| Cancelled, no refund | payment's `OrderCancelledConsumer`; does the event carry `paymentId`? |
| `refund_status` stuck at `PENDING` | the Stripe call failing: its retries, then `dlq.payment.payment-ordering-order-status_changed` and `x-dlq-error`. For a refund Stripe reported as pending: the `refund.updated` webhook (locally: `stripe listen`) |
