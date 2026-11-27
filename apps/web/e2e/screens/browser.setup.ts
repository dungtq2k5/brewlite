import { test as setup } from '@playwright/test';
import { adminToken, api } from '../support';
import { browserImage, startBrowserServer } from './browser-server';
import { sql } from './data';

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

// The admin specs soft-delete what they make, so the *Deleted* lists fill with `e2e-…` rows (and the
// menu spec's `E2E empty …` categories) that the admin rows would draw. Nothing refers to a deleted
// test row (no order holds one), so they are removed for good here — test rows only, never the seed.
setup('remove deleted test rows from the menu', () => {
  const test = `name_en ~ '^(e2e-|E2E )'`;
  sql(
    'catalog',
    `delete from products p where deleted_at is not null and ${test}
       and not exists (select 1 from stock_reservations r where r.product_id = p.id);
     delete from toppings where deleted_at is not null and ${test};
     delete from categories c where deleted_at is not null and ${test}
       and not exists (select 1 from products p where p.category_id = c.id);`,
  );
});
