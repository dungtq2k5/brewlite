import { ordersControllerListMyOrders } from '@brewlite/api-client';
import { OrderList } from '@/components/orders/OrderList';
import { BackToMenu } from '@/components/product/BackToMenu';
import { getT } from '@/i18n/server';
import { withRequestId } from '@/lib/with-request-id';
import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT('orders');
  return { title: t('title') };
}

/** `/orders` — the customer's orders, newest first, twenty at a time. */
export default async function OrdersPage() {
  const [{ t }, { t: tm }, res] = await Promise.all([
    getT('orders'),
    getT('menu'),
    ordersControllerListMyOrders({ limit: 20 }).catch((error: unknown) => {
      throw withRequestId(error);
    }),
  ]);
  const orders = res.status === 200 ? (res.data.data ?? []) : [];
  const nextCursor = res.status === 200 ? (res.data.meta?.nextCursor ?? null) : null;
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <BackToMenu label={tm('product.back')} />
      <h1 className="text-[28px] leading-9 font-bold">{t('title')}</h1>
      <OrderList initial={orders} nextCursor={nextCursor} />
    </div>
  );
}
