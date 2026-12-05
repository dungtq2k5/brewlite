import Link from 'next/link';
import {
  adminCategoriesControllerList,
  adminProductsControllerList,
  AdminProductsControllerListSort,
} from '@brewlite/api-client';
import { AdminTable, Td, Th } from '@/components/admin/AdminTable';
import { FilterBar } from '@/components/admin/FilterBar';
import { PageHeader } from '@/components/admin/PageHeader';
import { ProductRestoreArea, ProductRestoreButton } from '@/components/admin/ProductRestore';
import { Pill, rowAction } from '@/components/admin/Pill';
import { Pagination } from '@/components/admin/Pagination';
import { TableState } from '@/components/admin/TableState';
import { ProductImage } from '@/components/menu/ProductImage';
import { formatVnd, localized } from '@/i18n/format';
import { getT } from '@/i18n/server';
import {
  ADMIN_PAGE_SIZE,
  firstParam,
  readChoice,
  readFlag,
  readPage,
  readSearch,
  type RawParams,
} from '@/lib/admin/list-params';
import { noPhotoVariant } from '@/lib/menu';
import { customerSees } from '@/lib/staff/stock';
import { withRequestId } from '@/lib/with-request-id';
import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT('admin');
  return { title: t('product.title') };
}

const SORTS = Object.values(AdminProductsControllerListSort);

/** `/admin/products` (`98:911`): search, category, Deleted, sort — all in the address. */
export default async function ProductsPage({
  searchParams,
}: Readonly<{ searchParams: Promise<RawParams> }>) {
  const raw = await searchParams;
  const { t, locale } = await getT('admin');
  const page = readPage(raw);
  const q = readSearch(raw);
  const deleted = readFlag(raw, 'deleted');
  const sort = readChoice(raw, 'sort', SORTS, 'sortOrder');
  const categoryParam = firstParam(raw, 'categoryId');

  const [categoriesRes, productsRes] = await Promise.all([
    adminCategoriesControllerList({}),
    adminProductsControllerList({
      page,
      pageSize: ADMIN_PAGE_SIZE,
      sort,
      deleted: deleted ? 'true' : 'false',
      ...(q ? { q } : {}),
      ...(categoryParam ? { categoryId: categoryParam } : {}),
    }),
  ]).catch((error: unknown) => {
    throw withRequestId(error);
  });
  const categories = categoriesRes.status === 200 ? (categoriesRes.data.data ?? []) : [];
  const rows = productsRes.status === 200 ? (productsRes.data.data ?? []) : [];
  const total = productsRes.status === 200 ? (productsRes.data.meta?.total ?? 0) : 0;
  const position = new Map(categories.map((c, i) => [c.id, i]));
  const categoryId = categories.some((c) => c.id === categoryParam) ? categoryParam : '';
  const current: Record<string, string> = {
    ...(q ? { q } : {}),
    ...(deleted ? { deleted: 'true' } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(sort === 'sortOrder' ? {} : { sort }),
    ...(page > 1 ? { page: String(page) } : {}),
  };
  const filtered = Boolean(q || deleted || categoryId);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('product.title')}
        intro={
          deleted
            ? t('product.countDeleted', { products: total }) // `98:1528`: no live category count here
            : t('product.count', { products: total, categories: categories.length })
        }
      >
        <Link href="/admin/products/new" className="btn btn-primary min-h-11">
          {t('product.new')}
        </Link>
      </PageHeader>

      <FilterBar
        current={current}
        selects={[
          {
            key: 'categoryId',
            label: t('product.categoryLabel'),
            value: categoryId,
            options: [
              { value: '', label: t('product.categoryAll') },
              ...categories.map((c) => ({
                value: c.id,
                label: t('product.categoryIs', { name: localized(c.name, locale) }),
              })),
            ],
          },
        ]}
        sort={{
          value: sort,
          options: SORTS.map((value) => ({ value, label: t(`product.sort.${value}`) })),
        }}
      />

      {rows.length === 0 ? (
        <TableState
          filtered={filtered}
          none={deleted ? t('product.noneDeleted') : t('product.none')}
          action={
            !filtered && (
              <Link href="/admin/products/new" className="btn btn-primary min-h-11">
                {t('product.new')}
              </Link>
            )
          }
        />
      ) : (
        <ProductRestoreArea>
          <AdminTable caption={t('product.title')} rows="fit">
            <thead>
              <tr>
                <Th>{t('product.cols.name')}</Th>
                <Th className="hidden w-[132px] min-[1280px]:table-cell">
                  {t('product.cols.category')}
                </Th>
                <Th className="w-[122px] text-right">{t('product.cols.price')}</Th>
                <Th className="w-[202px]">{t('product.cols.sees')}</Th>
                <Th className="w-[92px]">
                  <span className="sr-only">
                    {deleted ? t('action.restore') : t('action.edit')}
                  </span>
                </Th>
              </tr>
            </thead>
            <tbody className="text-[15px] leading-[22px]">
              {rows.map((p) => {
                const name = localized(p.name, locale);
                const sees = customerSees(p.isAvailable, p.stockQty);
                return (
                  <tr key={p.id}>
                    <Td>
                      <div className="flex items-center gap-3">
                        <div className="bg-base-200 size-11 shrink-0 overflow-hidden rounded-[10px]">
                          <ProductImage
                            imageUrl={p.imageUrl}
                            name=""
                            variant={noPhotoVariant(position.get(p.categoryId) ?? 0)}
                            iconSize={22}
                          />
                        </div>
                        {/* Frame 98:911: the two names, no underline; the name stays the row's link. */}
                        <div>
                          <Link
                            href={`/admin/products/${p.id}`}
                            className={`font-semibold hover:underline ${deleted ? 'text-base-content/72' : ''}`}
                          >
                            {name}
                          </Link>
                          <p className="text-base-content/72 text-[13px] leading-[18px]">
                            {localized(p.name, locale === 'vi' ? 'en' : 'vi')}
                          </p>
                        </div>
                      </div>
                    </Td>
                    <Td className="hidden min-[1280px]:table-cell">
                      {localized(p.categoryName, locale)}
                    </Td>
                    <Td className="text-right tabular-nums">{formatVnd(p.basePriceVnd, locale)}</Td>
                    <Td>
                      {deleted ? (
                        <Pill fill="bg-base-200" dot="bg-base-content">
                          {t('status.deleted')}
                        </Pill>
                      ) : sees === 'onSale' ? (
                        <Pill fill="bg-secondary text-secondary-content" dot="bg-secondary-content">
                          {t('sees.onSale')}
                        </Pill>
                      ) : (
                        <Pill fill="bg-neutral text-neutral-content" dot="bg-neutral-content">
                          {t(`sees.${sees}`)}
                        </Pill>
                      )}
                    </Td>
                    <Td className="text-right whitespace-nowrap">
                      {/* Frame 98:1528: a deleted row restores from the list. */}
                      {deleted ? (
                        <ProductRestoreButton
                          id={p.id}
                          name={name}
                          category={localized(p.categoryName, locale)}
                        />
                      ) : (
                        <Link
                          href={`/admin/products/${p.id}`}
                          className={`${rowAction} text-primary inline-flex items-center`}
                        >
                          {t('action.edit')}
                        </Link>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </AdminTable>
          <Pagination
            path="/admin/products"
            current={current}
            page={page}
            pageSize={ADMIN_PAGE_SIZE}
            total={total}
          />
        </ProductRestoreArea>
      )}
    </div>
  );
}
