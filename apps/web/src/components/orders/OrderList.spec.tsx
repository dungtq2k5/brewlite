// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { OrderResponseDto } from '@brewlite/api-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { press, renderWithI18n } from '../../../test/render';
import { OrderList } from './OrderList';

const actions = vi.hoisted(() => ({ loadMoreOrders: vi.fn() }));
vi.mock('@/actions/orders', () => actions);
vi.mock('./OrderRow', () => ({
  OrderRow: ({ order }: { order: OrderResponseDto }) => <li>{order.id}</li>,
}));

const order = (id: string) => ({ id }) as OrderResponseDto;

beforeEach(() => vi.clearAllMocks());

describe('OrderList', () => {
  it('appends the next page without repeating an order, until there is no cursor', async () => {
    actions.loadMoreOrders
      .mockResolvedValueOnce({ ok: false, code: 'INTERNAL' })
      .mockResolvedValueOnce({
        ok: true,
        data: { orders: [order('b'), order('c')], nextCursor: null },
      });
    renderWithI18n(<OrderList initial={[order('a'), order('b')]} nextCursor="c1" />);
    const more = screen.getByRole('button', { name: 'Load more' });
    fireEvent.click(more);
    expect(await screen.findByRole('alert')).toBeTruthy();

    await press(more);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull());
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['a', 'b', 'c']);
    expect(actions.loadMoreOrders).toHaveBeenLastCalledWith('c1');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
