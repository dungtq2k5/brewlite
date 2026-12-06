# Changelog

All notable changes to BrewLite are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Every package in the monorepo shares one version.

## [Unreleased]

## [1.0.0] — 2026-12-06

The first release: ordering ahead and paying without cash at one small coffee shop, for customers, staff and an admin. [`docs/product-overview.md`](docs/product-overview.md) describes every feature, and [`docs/decisions/`](docs/decisions/) records why it is built this way (ADRs 0001–0036).

### Added

#### Customer

- **Menu** by category in English and Vietnamese, with a *sold out* badge, a dismissible hero and search by name that ignores accents and case.
- **Product page** with sizes, allowed toppings and a quantity, priced live as you choose.
- **Cart** that works for a guest, survives a reload, a sign-in and a failed payment, and badges every page.
- **Accounts:** register and sign in with email and password, or continue with Google. Change your password, or set a first one on a Google-only account. Your language preference follows your account.
- **Checkout** with the server's quote, promo codes and loyalty points spent as a discount. Placing an order is idempotent: a double tap makes one order.
- **Cashless payment** through embedded Stripe Checkout (card or wallet). An order is marked paid by Stripe's webhook, never by the browser. A built-in fake provider replaces Stripe for tests and offline demos.
- **Live tracking** of each order (*paid → preparing → ready → collected*) over server-sent events, plus order history and a points ledger.
- **Installable** as a progressive web app, with an offline page.

#### Staff

- **Live order board** (*Paid → Preparing → Ready*), oldest first, with wait times, an alert and an optional chime for each new order, and 5 seconds to take back *Ready* or *Collected*.
- **Cancel a paid order** with a reason; the customer is refunded automatically.
- **Sold-out toggle** and stock count per product.

#### Admin

- **Menu:** categories, products with photos, sizes and allowed toppings, and toppings. Delete and restore throughout.
- **Promotions:** create, edit, switch off, delete and restore.
- **Users:** search, change role, lock (with a reason, optionally until a date), deactivate and restore. Nobody can do these to the last active admin or to themselves.
- **Orders:** every order with filters, its timeline and its payments.
- **Overview:** today's sales, a range by day and the top products.

#### Platform

- A Next.js 16 web app behind Caddy, over a NestJS gateway and four services (identity, catalog, ordering, payment). They talk gRPC between services, and send events over NATS JetStream with a transactional outbox.
- One PostgreSQL database per service (Prisma 7), and Redis for state that can be rebuilt.
- Business rules enforced and tested at the source: the order state machine, idempotent payment, stock that never oversells under concurrent orders, promotions and loyalty points.
- `pnpm seed:dev:apply` fills a development stack with a believable demo café.

#### Quality

- Unit, integration, contract and end-to-end tests. Coverage is **at least 90 %** in every measured package by SonarCloud's formula, the web included.
- A **screens suite** holds every designed state to an approved screenshot, reviewed against its Figma frame, with an accessibility check (axe) on each.
- CI on every pull request: typecheck, lint, format, generated-code drift checks, a high-severity advisory gate on runtime dependencies, smoke, e2e, screens, coverage and SonarCloud's quality gate.

#### Documentation

- A product overview, an architecture and tech-stack guide, development conventions, an API plan, a relational data model, a demo script and 36 ADRs, all under [`docs/`](docs/README.md).
- Six end-to-end flows (sign-in, the menu, placing an order, paying, an order's lifecycle, live updates), checked against the code, each with its edge cases and a *symptom → where to look* table: [`docs/references/flows/`](docs/references/flows/README.md).
- One entity-relationship diagram per database, generated from its Prisma schema, which CI keeps current: [`docs/references/erds/`](docs/references/erds/).

### Not included

- *Continue with Apple*: it is built behind a flag that is off, because it needs a paid Apple Developer account.
- Password reset by email, delivery, table service and cash: out of scope (product overview §11.4).

[Unreleased]: https://github.com/dungtq2k5/brewlite/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/dungtq2k5/brewlite/releases/tag/v1.0.0
