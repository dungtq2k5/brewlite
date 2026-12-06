# Flow — paying for an order

**How a `PENDING` order becomes `PAID`.** The browser starts a payment and shows Stripe's form, but **never decides the outcome**. Stripe's webhook does (or the fake provider, which produces exactly the same events), and an event carries the result to ordering.

[ADR 0017](../../decisions/0017-stripe-checkout-is-the-payment-surface.md) · [ADR 0020](../../decisions/0020-idempotency-keys-are-enforced-by-a-unique-constraint.md) · [ADR 0006](../../decisions/0006-events-leave-through-a-transactional-outbox.md)

---

## 1. Starting a payment

The order's page, `/orders/[id]`, is where paying happens while the order is `PENDING` or `PAYMENT_FAILED`. A fresh order with no payment **starts one on arrival**. After a failure, a new one waits for *Try again*.

```mermaid
sequenceDiagram
  autonumber
  participant W as Web server (Server Action)
  participant G as Gateway
  participant Pay as payment
  participant O as ordering
  participant S as Stripe
  W->>G: POST /payments {orderId} + Idempotency-Key
  G->>Pay: CreatePayment (12 s deadline)
  Pay->>Pay: transaction, first statement: advisory lock on the order
  Pay->>Pay: key seen → return it (another order → 422) · an open PENDING payment → return it
  Pay->>O: BeginPayment(orderId, userId, paymentId)
  O->>O: conditional write: still payable and before expires_at → current payment set, expires_at raised
  O-->>Pay: orderNo, totalVnd
  Pay->>Pay: insert the payment PENDING for totalVnd
  alt Stripe
    Pay->>S: checkout.sessions.create (same idempotency key)
    S-->>Pay: session id, expiry, client secret
    Pay->>Pay: store the session id and expiry
  else fake provider
    Pay->>Pay: nothing (the page shows Simulate success / failure)
  end
  Pay-->>W: 201 a new payment (200 a returned one)
```

- **The advisory lock serialises every `CreatePayment` for one order.** Without it, two tabs with different keys would both pass the "open payment?" check and both call `BeginPayment`, and the order would point at a payment that doesn't exist.
- **`BeginPayment`** (`OrdersService.beginPayment`) reads the order first (`ORDER_NOT_PAYABLE` if it isn't the caller's, payable and before its deadline). From `PENDING` it is one conditional update, with no history row. From `PAYMENT_FAILED` it is a full transition back to `PENDING`, with a history row **and** an `ordering.order.status_changed` event. `expires_at` is only ever raised, never lowered.
- **`BeginPayment` and the expiry job race, and the first commit wins.** `BeginPayment`'s update requires `expires_at > now`; `OrdersExpireJob`'s requires `expires_at <= now`; both require `status IN (PENDING, PAYMENT_FAILED)`. A payment started in the same second as the expiry tick is never half-applied.
- **`BeginPayment` commits in ordering before payment calls Stripe.** If Stripe then fails, or payment's transaction times out, payment rolls back but the order still names that payment as its current one. The order's page (`loadPayment`) treats a current payment that answers 404 as **no payment** and starts a new one on arrival. `BeginPayment`'s condition never looks at the pointer, so it overwrites it. Any other failure to load the payment is an error, never "none".
- **The amount is ordering's**, read inside `BeginPayment`. Stripe gets one line, *BrewLite order #N*, priced at the order's total in VND. VND has no minor unit, so it is never multiplied by 100.
- **Stripe's own timeout does not fire when Stripe is unreachable.** payment wraps every call in `STRIPE_TIMEOUT_MS` and answers `503 PAYMENT_PROVIDER_UNAVAILABLE`.

## 2. The outcome arrives

```mermaid
sequenceDiagram
  autonumber
  participant S as Stripe
  participant G as Gateway
  participant Pay as payment
  participant N as JetStream
  participant O as ordering
  S->>G: POST /webhooks/stripe (raw body, Stripe-Signature)
  G->>Pay: forward the raw body
  Pay->>Pay: verify the signature · insert the event id (seen → done)
  Pay->>Pay: one transaction: store the intent id, read the payment method (a Stripe call), PaymentOutcomeService.apply: PENDING → SUCCEEDED + outbox row
  G-->>S: 200 {received: true}
  Pay--)N: payment.payment.succeeded (via the relay)
  N--)O: PaymentSucceededConsumer
  O->>O: PENDING / PAYMENT_FAILED → PAID, points earned, outbox row, one transaction
  O--)N: ordering.order.status_changed (PENDING → PAID)
```

- **Fulfil from the webhook, never from the return page.** A customer can pay and close the tab; the order is still paid.
- **`PaymentOutcomeService.apply`** is the one place an outcome is applied, for the Stripe webhook and for `fake-confirm` alike. It is a conditional update from `PENDING` with one outbox row.
- **A duplicate webhook** inserts nothing new and is acknowledged. **A failed effect** rolls back the event id too, so Stripe's retry is processed. An `INVALID_STATE` from `apply` (the payment already settled) is treated as a late duplicate.
- **A `checkout.session.completed` that is still unpaid** changes nothing; the async events settle it later.
- **The payment method is read from Stripe inside the transaction**, which is why the gateway gives the webhook a longer deadline.
- **ordering's consumer checks, in order:** the order exists and the amount equals its total (otherwise a bug: dead-lettered); already `PAID` or later → nothing; `CANCELLED` → the late payment (§3); otherwise `PAID`. **Points are earned in the same transaction**, exactly once per order: `pointsEarnable(total)`.
- From `ordering.order.status_changed`, catalog confirms the stock reservation, and the browser hears about it (see [live-updates](./live-updates.md)). The order's page shows *Confirming your payment…* until then.
- **The cart empties once the order has been paid.** `OrderView` calls `clearIfPlaced(order.id)` when the status is `PAID`, `PREPARING`, `READY` or `COMPLETED` (`PAID_ON`), or `CANCELLED` with a `paidAt` (paid, then cancelled and refunded). It empties only the cart that placed this order.

**Failure:** `checkout.session.async_payment_failed`, `checkout.session.expired` or *Simulate failure* → payment `FAILED` / `EXPIRED` → `payment.payment.failed` → `PaymentFailedConsumer` moves the order to `PAYMENT_FAILED`, **only if** it is still `PENDING` and its current payment is this one. The cart is kept; *Try again* starts a new payment for the same order.

## 3. A payment that arrives too late

If the order was cancelled before the success arrived (it expired in the same minute, or the customer cancelled it), the order **stays `CANCELLED`**. `OrdersService.rejectPayment` publishes `ordering.payment.rejected`, and payment's `PaymentRejectedConsumer` refunds it in full with reason `ORDER_NOT_PAYABLE`, through the same refund path as a staff cancel (see [order-lifecycle](./order-lifecycle.md)). **The refund lives on payment's side only.** The order was never paid, so its `refund_status` stays `NONE` and its page shows no refund. The cart is kept too, since the order has no `paidAt`.

---

## 4. Edge cases

| Situation | What happens | Why |
| :---- | :---- | :---- |
| Reload, or a second tab, on a fresh order | the open `PENDING` payment is returned | one open payment per order, whatever the key |
| Two tabs with different keys | serialised by the advisory lock | otherwise `current_payment_id` could name a lost payment |
| The same webhook twice | the second is acknowledged, nothing done | the event id is unique |
| A webhook for an unknown session | logged, answered `200` | retrying it can never succeed |
| Success after cancellation | the order stays `CANCELLED`; a full refund, recorded in payment | §3 |
| Stripe fails after `BeginPayment` | payment rolls back; the order still names that payment; the page starts a new one | ordering committed first; a 404 payment counts as none |
| Stripe unreachable | `503 PAYMENT_PROVIDER_UNAVAILABLE` within `STRIPE_TIMEOUT_MS` | the SDK's own timeout doesn't fire |
| The fake provider in production | refused at boot (env validation) | a switch that marks orders paid must be impossible there |

## 5. When it misbehaves — where to look first

| Symptom | Look at |
| :---- | :---- |
| Paid in Stripe, order still `PENDING` | did the webhook arrive? Locally: `stripe listen` running, logged in to the same account as the key, its `whsec_` in payment's `STRIPE_WEBHOOK_SECRET` |
| Webhook arrives, answered 400 | `WEBHOOK_SIGNATURE_INVALID`: the gateway must forward the **raw** body (`rawBody: true`); the `stripe-signature` header present; the right `STRIPE_WEBHOOK_SECRET`; payment not running the **fake** provider, which refuses every webhook |
| Payment `SUCCEEDED`, order not `PAID` | the outbox row was published? `PaymentSucceededConsumer`'s redeliveries, then the `DLQ` stream |
| *Confirming your payment…* never ends | most likely the order never became `PAID` (the row above). The page re-reads on every event and every reconnect, so a stream that drops and comes back fixes itself. |
| The order points at a payment that doesn't exist | Stripe failed after `BeginPayment` committed (§1); the page starts a new payment on the next visit |
