# Flow — the menu: read, cached, edited, sold out

**How the menu reaches a guest's phone, and how an admin's edit or a counter's sold-out tap reaches it back.** catalog owns the menu. One Redis key caches the product list, and every admin or staff write deletes that key.

[ADR 0023](../../decisions/0023-redis-holds-only-reconstructible-state.md) · [ADR 0030](../../decisions/0030-rows-others-cite-are-soft-deleted-and-accounts-are-locked-or-deactivated.md) · [ADR 0018](../../decisions/0018-stock-is-reserved-at-order-creation-under-optimistic-locking.md)

---

## 1. Reading the menu

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant W as Web server (MenuPage)
  participant G as Gateway
  participant C as catalog
  participant R as Redis
  participant P as PostgreSQL (catalog)
  B->>W: GET /
  par categories
    W->>G: GET /categories
    G->>C: ListCategories
    C->>P: read categories (no cache)
  and products
    W->>G: GET /products
    G->>C: ListProducts
    C->>R: MenuCache.getOrLoad: get catalog:menu
    alt hit
      R-->>C: the product list
    else miss
      C->>P: loadMenu: live products in live, active categories, with size prices
      C->>R: set catalog:menu (PX MENU_CACHE_TTL_MS)
    end
  end
  C-->>G: categories, products
  G-->>W: categories, products
  W-->>B: the page, rendered on the server (groupMenu)
```

- **The menu needs no account.** Every menu page renders for a guest.
- **Only the product list is cached** (`MENU_KEY`, `catalog:menu`). Categories and a single product (`GetProduct`, the product page) are read from the database each time.
- **A Redis error never fails the request.** `MenuCache` logs one warning and reads the database instead. When the read from Redis failed, it doesn't try to write back either. Redis holds nothing that cannot be rebuilt.
- **The web app caches no API data.** One cache, one place to invalidate.
- **If either call fails**, the page treats that list as empty and renders an empty menu, with no error shown.
- **Search** filters on the device, with no server call. It ignores accents, case and `đ`, and keeps results grouped by category.
- **What's absent:** products in a deleted or inactive category, and deleted products. A category with nothing to show is hidden. A product switched to unavailable (`isAvailable` false) stays on the menu, **shown as sold out**.

## 2. Edits reach the menu by deletion, not by update

**Every admin and staff write deletes `catalog:menu` after it commits**: every category, product, topping, sold-out toggle and stock count. The rule is the same for all of them; nobody decides per write whether the cache would show it. `MENU_CACHE_TTL_MS` is only the backstop.

**Stock writes from orders are the exception.** The menu shows *sold out* (`isSoldOut`), never the count, so only a change to that matters: `StockService.reserveStock` deletes the key when stock reaches zero, `releaseForOrder` when it comes back from zero, and `confirmForOrder` never.

- **Admin edits** (`/admin/categories`, `/admin/products`, `/admin/toppings`): create, edit, delete and restore. Deleting is a **soft delete**: the row keeps every column and records when and by whom. A category with live products cannot be deleted (`CATEGORY_IN_USE`).
- **Product photos** (`AdminProductsService.setImage`): the image is uploaded to Firebase Storage first (`FirebaseStorageProvider`), then the product is updated. If the update fails, the new image is deleted (best effort). Then the old image is deleted, then the cache key. A failed clean-up leaves an orphan file, never a broken product.
- **A photo is refused as `IMAGE_INVALID`** (422): `reason: TYPE` when its bytes aren't a real image type (catalog reads the magic bytes), `reason: SIZE` over `PRODUCT_IMAGE_MAX_BYTES` (the gateway's upload limit). The web's Server Action checks the size first too.
- **A failed invalidation never fails the write** that triggered it. The menu is stale until the TTL, and the warning in the log says so.

## 3. Sold out — two different switches

| Switch | Who sets it | Where it comes from |
| :---- | :---- | :---- |
| **Stock reaching zero** | automatic | a counted product (`stock_qty` not null) whose last unit was reserved by an order (see [ordering](./ordering.md)) |
| **The sold-out toggle** | staff, at `/staff/products` | a manual switch, for a drink they can't make today |

Toppings are never counted: a topping that ran out is switched off, at `/staff/toppings`.

A sold-out product **still opens**. Its page says why it can't be added, and *Add to cart* is disabled.

---

## 4. Edge cases

| Situation | What happens | Why |
| :---- | :---- | :---- |
| Redis down | the product list is read from the database on every request | the cache is an optimisation, never a dependency |
| `FLUSHALL` on Redis | the next read rebuilds the cache | Redis holds only reconstructible state |
| An order takes stock but not the last unit | the cache is kept | the menu shows sold out, not the count |
| A product in a customer's cart gets deleted | checkout refuses it, and the line can be removed | the cart is a preview; the server's quote decides |
| A price changes after an order is placed | the order keeps its price | order lines snapshot names and prices |
| Deleting a category that still has products | refused, `CATEGORY_IN_USE` | delete or move the products first |
| A JSON body over the limit | `413 PAYLOAD_TOO_LARGE` | that code is for JSON bodies; an image is `IMAGE_INVALID` |

## 5. When it misbehaves — where to look first

| Symptom | Look at |
| :---- | :---- |
| An edit doesn't show on the menu | the warning from `MenuCache` about the deletion; then the key `catalog:menu` |
| The menu is empty, no error | one of `MenuPage`'s two calls failed: the gateway or catalog |
| The menu is slow on every load | Redis is down, so every product read goes to the database |
| A product reads as sold out with stock left | the sold-out toggle, or `isAvailable` false; both are separate from the count |
| A photo uploads but doesn't show | `ImageUrlBuilder` builds the URL from `STORAGE_PUBLIC_BASE_URL`, and the CSP reads the same variable. The URL is stored inside the cached list, so a config change shows only after the TTL or the next write. |
