import { test as setup } from '@playwright/test';
import { adminToken, api } from '../support';
import { browserImage, startBrowserServer } from './browser-server';
import { newId } from '@brewlite/contracts';
import { notSeeded, sql } from './data';

setup(`start the pinned browser (${browserImage()})`, async () => {
  setup.setTimeout(180_000); // a first run pulls the image
  await startBrowserServer();
});

// A run of the admin specs cut short leaves its `e2e-<run>-…` products and categories live, and the
// menu rows would draw them. Soft-deleted here, as that spec's own clean-up does.
setup('clear menu rows left by an interrupted admin run', async () => {
  const token = await adminToken();
  for (const path of ['/admin/products', '/admin/categories']) {
    const { body } = await api<{ data: { id: string; name: { en: string } }[] }>(
      `${path}${path.endsWith('products') ? '?pageSize=100' : ''}`,
      { token },
    );
    for (const row of body.data.filter((r) => r.name.en.startsWith('e2e-')))
      await api(`${path}/${row.id}`, { method: 'DELETE', token });
  }
});

// The admin specs soft-delete what they make, so the *Deleted* lists fill with `e2e-…` rows that
// the admin rows would draw; they are removed for good here. Three limits, each in the statement:
// a name starting `e2e-`, already soft-deleted, and never a seeded id (`notSeeded`).
setup('remove deleted test rows from the menu', () => {
  const limits = `name_en like 'e2e-%' and deleted_at is not null and ${notSeeded()}`;
  sql(
    'catalog',
    `delete from products p where ${limits}
       and not exists (select 1 from stock_reservations r where r.product_id = p.id);
     delete from toppings where ${limits};
     delete from categories c where ${limits}
       and not exists (select 1 from products p where p.category_id = c.id);`,
  );
});

// The rows' two promotions, which the services' seeds do not make (CI seeds nothing else): created
// when missing, as the demo seed (`scripts/seed-dev.mjs`) defines them; kept as they are when
// present. WELCOME10 is live, 10 % off with no cap — the checkout rows' *−₫23,600* on ₫236,000.
// SUMMER15 has ended; the admin rows give it the frame's values and put it back afterwards. Ids are
// UUIDv7, as the API makes them (ADR 0009): a v4 one is refused by every route that takes an id.
setup('ensure the promotions the rows use', () => {
  sql(
    'ordering',
    `insert into promotions (id, code, description, discount_type, discount_value, max_discount_vnd,
       min_subtotal_vnd, starts_at, ends_at, max_uses, per_user_limit)
     values
       ('${newId()}', 'WELCOME10', 'Welcome — 10% off a first order', 'PERCENT', 10, null, 0,
        now() - interval '60 days', now() + interval '365 days', null, 1),
       ('${newId()}', 'SUMMER15', 'Summer — 15% off, ended', 'PERCENT', 15, 20000, 50000,
        now() - interval '75 days', now() - interval '35 days', 200, 1)
     on conflict (code) do nothing`,
  );
});
