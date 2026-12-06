# Flow — events, and how a change reaches a screen

**How a state change in one service becomes a reaction in another, and a line on a customer's phone or the counter's tablet.** Two paths share one source: a transactional outbox, published to NATS JetStream. Durable consumers turn events into effects in other services. The gateway's one ephemeral consumer turns them into server-sent events for browsers.

[ADR 0005](../../decisions/0005-grpc-for-synchronous-calls-and-jetstream-for-events.md) · [ADR 0006](../../decisions/0006-events-leave-through-a-transactional-outbox.md) · [ADR 0022](../../decisions/0022-order-updates-reach-browsers-as-server-sent-events.md)

---

## 1. From a commit to the broker

```mermaid
flowchart LR
  TX[[service transaction:<br/>state change + outbox_events row]] --> DB[(outbox_events)]
  DB --> RELAY[OutboxRelay<br/>claims a batch<br/>FOR UPDATE SKIP LOCKED]
  RELAY -->|Nats-Msg-Id = outbox id| JS[(JetStream<br/>ORDERING · PAYMENT)]
  JS --> DUR[durable consumers<br/>in other services]
  JS --> EPH[gateway's ephemeral consumer<br/>OrderEventsSource]
  DUR -->|10 deliveries failed| DLQ[(DLQ stream)]
```

- **Every event leaves through the outbox.** The row is written in the same transaction as the change, so a crash between commit and publish delays an event and never loses it.
- **`OutboxRelay` is the only publisher.** It claims rows in `id` order, publishes each with `Nats-Msg-Id` set to the outbox id (JetStream drops a duplicate within its 2-minute window), and **stops at the first failure**, so one order's events keep their order.
- **Every subject is declared with its zod schema** in `packages/contracts/src/events/`. A subject not declared there does not exist.
- **A failed cycle backs off** (`OutboxRelay.runCycle`), 1 s doubling to 10 s. The failing row gets `attempts + 1` and its `last_error`. A publish refused for want of a stream re-creates the streams once, then retries (`publishWithRepair`).
- `OutboxPruneJob` deletes rows published more than 7 days ago.

## 2. Durable consumers — effects in other services

| Subject | Consumer | Effect |
| :---- | :---- | :---- |
| `payment.payment.succeeded` | ordering's `PaymentSucceededConsumer` | `PAID` and points, or `ordering.payment.rejected` |
| `payment.payment.failed` | ordering's `PaymentFailedConsumer` | `PAYMENT_FAILED`, if still current |
| `ordering.order.status_changed` | catalog's `OrderStatusConsumer` | confirm or release stock reservations |
| `ordering.order.status_changed` (a paid order cancelled) | payment's `OrderCancelledConsumer` | refund |
| `ordering.payment.rejected` | payment's `PaymentRejectedConsumer` | refund (`ORDER_NOT_PAYABLE`) |
| `payment.refund.succeeded` | ordering's `PaymentRefundSucceededConsumer` | `refund_status` `REFUNDED`, if still `PENDING` |
| `payment.refund.failed` | ordering's `PaymentRefundFailedConsumer` | `refund_status` `FAILED`, if still `PENDING` |

- **Every consumer is idempotent by its own write**: a conditional update (`WHERE status = …`) or a unique key. A redelivery, or an old event arriving late, changes nothing. No service keeps a "processed events" table.
- **Redelivery backs off** with the delivery count: 1 s, 5 s, 30 s, 2 min, then 5 min. After `MAX_DELIVER` (10) deliveries the message is copied to `dlq.<service>.<durable>` with the error in `x-dlq-error`, and dropped. The durable's name is the service and the subject, dots turned to dashes: catalog's consumer of `ordering.order.status_changed` dead-letters to `dlq.catalog.catalog-ordering-order-status_changed`.
- **`PoisonMessage` dead-letters at once**, for a message that can never succeed, and so does a message that fails its schema. The ones thrown on purpose: a success event for a missing order or with the wrong amount (`applyPaymentSucceeded`), and a paid cancel that names no payment (`OrderCancelledConsumer`).
- **`ensureStreams` runs at boot on both ends**, so boot order never matters. A stream whose config differs from the code stops ordering, payment or catalog at boot, and names the field. The gateway still boots: `OrderEventsSource` logs *order events source failed; retrying* every 5 s, and no browser gets live updates until it's fixed.
- **A NATS restart heals itself**: consumers notice their stream or durable is gone, wait (1 s, doubling to 30 s), recreate it and carry on. The gateway re-subscribes.

## 3. The browser path — server-sent events

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser (EventSource)
  participant W as Web server (Route Handler)
  participant G as Gateway (SseStreams)
  participant N as JetStream
  participant O as ordering
  B->>W: GET /api/events/orders/[id] (cookie)
  W->>G: GET /orders/:id/events (Bearer), passThroughStream
  G->>O: GetOrder, scoped to the user (once)
  O-->>G: the order, or not found
  G-->>B: 404 if not theirs · 204 if already final · else ": connected"
  B->>B: router.refresh() on open
  N--)G: ordering.order.status_changed (OrderEventsSource)
  G-->>B: event: order.status (through the Route Handler)
  B->>B: router.refresh(): re-read the order over HTTP
  opt the frame is final (COMPLETED, CANCELLED)
    G-->>B: the stream ends, and the page shows a final status and closes its EventSource
  end
```

- **An event is a nudge, not the record.** It only says *order X is now status Y*. The page re-reads the order on every event and on every (re)connect, so a dropped frame costs latency, never data.
- **One NATS subscription serves every browser.** `OrderEventsSource` is an ordered, ephemeral consumer per gateway process. It feeds one in-process stream that every open connection subscribes to.
- **The Route Handler** (`passThroughStream`) answers `404` for an id that isn't a UUIDv7, `401` without `bl_at`, and `502` when the gateway can't be reached. Any other non-`200` from the gateway passes through as is.
- **The staff stream** (`/api/events/staff` → the gateway's `/staff/orders/events`, permission `order.board.read`) carries every order's changes. The board re-reads only for a frame that concerns it (`isRelevantFrame`), so a customer starting a payment doesn't refresh every tablet. It never ends, and never answers `204`.
- **A `: ping` every 25 s** keeps proxies from closing an idle stream.
- **A customer's stream ends with the order.** On a final frame the gateway ends the `200` stream. The page's refresh shows the final status, which disables the hook and closes the `EventSource`, so the browser doesn't reconnect. A reconnect anyway would get **`204`**, which an `EventSource` treats as the end.
- **When a stream drops**, the browser reconnects by itself while its `EventSource` is still connecting. Once it is closed, the page asks once more, and refreshes only for `204`, `401`, `403` or `404` (`pageChangedBy`). Either way it schedules a retry (`FIRST_RETRY_MS` 5 s, doubling to `LAST_RETRY_MS` 30 s, back to 5 s on open) and shows *Reconnecting…* after `RECONNECTING_AFTER_MS` (3 s) without a stream. The retries stop only when a refresh shows a final order.

---

## 4. Edge cases

| Situation | What happens | Why |
| :---- | :---- | :---- |
| A service crashes after its commit | the event goes out when the relay next runs | the outbox row committed with the change |
| The same event delivered twice | the second changes nothing | consumers are idempotent by their own write |
| NATS restarted with no volume | streams and consumers are recreated | `ensureStreams`, and consumers watch their status |
| A frame fails its schema at the gateway | logged and dropped | an ephemeral consumer has no DLQ; the page re-reads anyway |
| The gateway restarts | browsers reconnect and re-read | ephemeral consumers carry no state |

## 5. When it misbehaves — where to look first

| Symptom | Look at |
| :---- | :---- |
| A change committed, nothing happened elsewhere | `outbox_events` rows not marked published: the relay's log, NATS connectivity |
| The relay keeps retrying one row | it stops at the first failure on purpose; that row's `attempts` and `last_error` in `outbox_events` |
| A consumer's effect never happened | the `DLQ` stream (`dlq.<service>.<durable>`) and its `x-dlq-error` header |
| The tracking page doesn't update | the Route Handler's stream: `: connected` arrives? Then `OrderEventsSource` in the gateway |
| No live updates anywhere, services healthy | the gateway's log: *order events source failed; retrying* (a stream's config differs from the code) |
| The board reconnects in a loop | the session or permission is gone (`401`/`403`), or the gateway is down (`502`); the board retries each forever, every 30 s |
| A customer's page reconnects in a loop | a final order's stream answered `200` and closed instead of `204` |
| A service won't boot after a stream change | expected: `ensureStreams` refuses a changed stream; change it by hand |
