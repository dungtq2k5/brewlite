# Flows — what happens, end to end

Six documents, one per path through the system. Each answers the same four questions: **what starts it, which parts take part, how they talk, and what happens when something goes wrong.**

These documents describe; they do not decide. The wire contract is [`api-endpoints-plan.md`](../../api-endpoints-plan.md), the tables are [`rdm-spec.md`](../../rdm-spec.md), the rules are [`product-overview.md`](../../product-overview.md) §6, and the reasons are in [`decisions/`](../../decisions/). When a flow and one of those disagree, the flow is wrong.

## Find the flow by what you are asking

| You are asking | Read |
| :---- | :---- |
| *A signed-in user was sent back to the login page* | [sign-in](./sign-in.md), the refresh in the proxy |
| *Google sign-in made a second account* | [sign-in](./sign-in.md), linking by verified email |
| *The menu still shows the old price* | [menu](./menu.md), the cache and its invalidation |
| *A drink sold out but still shows as available* | [menu](./menu.md), stock crossing zero |
| *A double tap made two orders* (it should not) | [ordering](./ordering.md), the idempotency key |
| *The order was refused as out of stock* | [ordering](./ordering.md), the quote's check and then the reservation |
| *The customer paid and the order is still unpaid* | [payment](./payment.md), the webhook |
| *A payment succeeded on a cancelled order* | [payment](./payment.md), the late payment |
| *Why can't staff move this order?* | [order-lifecycle](./order-lifecycle.md): the state machine, then the moves each role may ask for |
| *An unpaid order disappeared* | [order-lifecycle](./order-lifecycle.md), the expiry job |
| *A refund did not happen* | [order-lifecycle](./order-lifecycle.md), the staff cancel |
| *The tracking page or the board does not update* | [live-updates](./live-updates.md) |
| *An event was published but nothing happened* | [live-updates](./live-updates.md), consumers and the dead-letter queue |

## Find the flow from an endpoint

The API documentation says what each endpoint **accepts and returns**. These documents describe what **happens** after that. Every route below sits under the gateway's `/api/v1` prefix.

| Route prefix | Flow |
| :---- | :---- |
| `/auth`, `/users/me`, `/admin/users` | [sign-in](./sign-in.md) |
| `/categories`, `/products`, `/admin/categories`, `/admin/products`, `/admin/toppings`, `/staff/products`, `/staff/toppings` | [menu](./menu.md) |
| `/orders/quote`, `POST /orders` | [ordering](./ordering.md) |
| `/payments` (with `/payments/:id/fake-confirm`), `/webhooks/stripe` | [payment](./payment.md) |
| `GET /orders/me`, `GET /orders/:id`, `/orders/:id/cancel`, `/staff/orders` | [order-lifecycle](./order-lifecycle.md) |
| `/orders/:id/events`, `/staff/orders/events` | [live-updates](./live-updates.md) |
| `/loyalty/me`, `/admin/orders`, `/admin/promotions`, `/admin/reports` | no flow: reads, and plain create-edit-delete; the API documentation is enough |

## Conventions these documents follow

- **Symbols, never line numbers.** `PaymentOutcomeService`, `canTransition`, `order-status.consumer.ts`. A line number goes stale on the next edit; a name survives a refactor that keeps it.
- **Rules by name, not by value.** *"until `expires_at`"* survives a change of constant; *"for 30 minutes"* does not.
- **One diagram per job.** A sequence diagram for a path across services, a state diagram for a lifecycle, a flowchart for a pipeline with branches.
- **Cross-references are prose.** *"see §4"*, never an anchor link. Anchors break silently when a heading changes.
- **Every flow ends with two tables:** edge cases, then *symptom → where to look*.
- **Follow the failing path.** Nobody opens a flow document when things are working.
