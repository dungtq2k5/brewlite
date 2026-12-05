// @vitest-environment happy-dom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AdminToppingResponseDto } from '@brewlite/api-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { press, renderWithI18n } from '../../../test/render';
import { ToppingsView } from './ToppingsView';

const actions = vi.hoisted(() => ({
  createTopping: vi.fn(),
  deleteTopping: vi.fn(),
  restoreTopping: vi.fn(),
  updateTopping: vi.fn(),
}));
vi.mock('@/actions/admin/toppings', () => actions);
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const PEARLS = {
  id: 't1',
  name: { en: 'Pearls', vi: 'Trân châu' },
  priceVnd: 8000,
  isAvailable: true,
  deletedAt: null,
} as AdminToppingResponseDto;
const ok = { ok: true, data: undefined };
const refused = (code: string, details?: unknown) => ({ ok: false, code, details });
const click = (name: string | RegExp, root: HTMLElement = document.body) =>
  press(within(root).getByRole('button', { name }));
const dialog = () => screen.getByRole('dialog', { hidden: true });

beforeEach(() => vi.clearAllMocks());

describe('ToppingsView', () => {
  it('says when there are none, live or deleted', async () => {
    const { unmount } = renderWithI18n(<ToppingsView toppings={[]} deleted={false} />);
    expect(screen.getByText('No toppings yet.')).toBeTruthy();
    unmount();
    renderWithI18n(<ToppingsView toppings={[]} deleted />);
    expect(screen.getByText('No deleted toppings.')).toBeTruthy();
  });

  it('creates a topping after checking the name pair and the price', async () => {
    actions.createTopping
      .mockResolvedValueOnce(refused('TOPPING_NAME_TAKEN', { locale: 'vi' }))
      .mockResolvedValueOnce(refused('INTERNAL'))
      .mockResolvedValueOnce(ok);
    renderWithI18n(<ToppingsView toppings={[PEARLS]} deleted={false} />);
    await click('New topping');
    await click('Create topping', dialog());
    expect(actions.createTopping).not.toHaveBeenCalled();

    fireEvent.change(within(dialog()).getByLabelText('English'), { target: { value: ' Jelly ' } });
    fireEvent.change(within(dialog()).getByLabelText('Tiếng Việt'), { target: { value: 'Thạch' } });
    fireEvent.change(within(dialog()).getByRole('textbox', { name: /^Price \(₫\)/ }), {
      target: { value: '5.000đ' },
    });
    expect(within(dialog()).getByText(/5,000/)).toBeTruthy();
    await click('Create topping', dialog());
    expect(
      await screen.findByText('Another topping already uses this Vietnamese name.'),
    ).toBeTruthy();
    expect(actions.createTopping).toHaveBeenCalledWith({
      name: { en: 'Jelly', vi: 'Thạch' },
      priceVnd: 5000,
    });

    await click('Create topping', dialog());
    expect(await within(dialog()).findByRole('alert')).toBeTruthy();
    await click('Create topping', dialog());
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it('edits a topping', async () => {
    actions.updateTopping.mockResolvedValue(ok);
    renderWithI18n(<ToppingsView toppings={[PEARLS]} deleted={false} />);
    await click('Edit');
    fireEvent.change(within(dialog()).getByRole('textbox', { name: /^Price \(₫\)/ }), {
      target: { value: '9000' },
    });
    await click('Save', dialog());
    await waitFor(() =>
      expect(actions.updateTopping).toHaveBeenCalledWith('t1', {
        name: PEARLS.name,
        priceVnd: 9000,
      }),
    );
  });

  it('flips availability, and puts the switch back when the save fails', async () => {
    actions.updateTopping.mockResolvedValueOnce(ok).mockResolvedValueOnce(refused('INTERNAL'));
    renderWithI18n(<ToppingsView toppings={[PEARLS]} deleted={false} />);
    const toggle = screen.getByRole('switch', { name: 'Available, Pearls' }) as HTMLInputElement;
    fireEvent.click(toggle);
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(actions.updateTopping).toHaveBeenCalledWith('t1', { isAvailable: false });

    fireEvent.click(toggle);
    expect(await screen.findByText('Couldn’t change availability. Try again.')).toBeTruthy();
    expect(toggle.checked).toBe(true);
  });

  it('deletes after the confirm, a refusal shown in the dialog', async () => {
    actions.deleteTopping.mockResolvedValueOnce(refused('INTERNAL')).mockResolvedValueOnce(ok);
    renderWithI18n(<ToppingsView toppings={[PEARLS]} deleted={false} />);
    await click('Delete');
    await click('Delete', dialog());
    expect(await within(dialog()).findByRole('alert')).toBeTruthy();
    await click('Delete', dialog());
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it('restores a deleted topping, or says why it could not', async () => {
    actions.restoreTopping.mockResolvedValueOnce(refused('INTERNAL')).mockResolvedValueOnce(ok);
    renderWithI18n(<ToppingsView toppings={[{ ...PEARLS, deletedAt: '2026-06-01' }]} deleted />);
    await click('Restore');
    expect(await screen.findByRole('alert')).toBeTruthy();
    await click('Restore');
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });
});
