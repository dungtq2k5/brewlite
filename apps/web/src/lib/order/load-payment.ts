import {
  ApiClientError,
  paymentsControllerGetPayment,
  type OrderResponseDto,
  type PaymentResponseDto,
} from '@brewlite/api-client';
import { withRequestId } from '@/lib/with-request-id';

export interface LoadedPayment {
  /** The payment to mount — only while the order waits for one. */
  payment: PaymentResponseDto | null;
  /**
   * Whether the order has a payment to show. A current payment that answers **404** counts as
   * none: `BeginPayment` committed, then Stripe or payment's own transaction failed, so the row
   * was never written. The page then starts one on arrival and `BeginPayment` repoints the order.
   * Any other failure keeps the pointer's word.
   */
  hasPayment: boolean;
}

export async function loadPayment(order: OrderResponseDto): Promise<LoadedPayment> {
  const pointer = order.currentPaymentId !== null;
  if (!pointer || (order.status !== 'PENDING' && order.status !== 'PAYMENT_FAILED')) {
    return { payment: null, hasPayment: pointer };
  }
  try {
    const res = await paymentsControllerGetPayment(order.currentPaymentId!);
    return { payment: res.status === 200 ? (res.data.data ?? null) : null, hasPayment: true };
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 404) {
      return { payment: null, hasPayment: false };
    }
    throw withRequestId(error);
  }
}
