// @vitest-environment happy-dom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { PromotionResponseDto } from '@brewlite/api-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { press, renderWithI18n } from '../../../test/render';
import { PromotionForm } from './PromotionForm';

const actions = vi.hoisted(() => ({
  createPromotion: vi.fn(),
  updatePromotion: vi.fn(),
  deletePromotion: vi.fn(),
}));
vi.mock('@/actions/admin/promotions', () => actions);
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const fill = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

function createForm() {
  renderWithI18n(<PromotionForm today="2026-06-01" inThirtyDays="2026-06-30" codeFont="" />);
  fireEvent.change(screen.getByRole('textbox', { name: /^Code/ }), {
    target: { value: 'summer15' },
  });
  fill('Percent', '15');
  fill(/^Cap/, '20000');
  fill(/^Minimum subtotal/, '50000');
}

const SUMMER15: PromotionResponseDto = {
  id: '01a24176-8354-761e-96cd-0ee10bf217e7',
  code: 'SUMMER15',
  description: 'June campaign',
  discountType: 'PERCENT',
  discountValue: 15,
  maxDiscountVnd: 20_000,
  minSubtotalVnd: 50_000,
  startsAt: '2026-05-31T17:00:00.000Z',
  endsAt: '2026-06-30T16:59:00.000Z',
  maxUses: 200,
  usedCount: 37,
  perUserLimit: 1,
  isActive: true,
  deletedAt: null,
  createdAt: '2026-05-01T00:00:00.000Z',
  updatedAt: '2026-05-01T00:00:00.000Z',
} as PromotionResponseDto;

beforeEach(() => vi.clearAllMocks());

describe('PromotionForm — a new promotion', () => {
  it('sends nothing while its own checks fail, and says how many things to fix', () => {
    createForm();
    fill('Percent', '150');
    fill(/^Ends/, '2026-05-31T23:59');
    fireEvent.click(screen.getByRole('button', { name: 'Create promotion' }));

    expect(screen.getByText(/2 things to fix/)).toBeTruthy();
    expect(screen.getByText('Use 1 to 100.')).toBeTruthy();
    expect(screen.getByText('End after the start.')).toBeTruthy();
    expect(actions.createPromotion).not.toHaveBeenCalled();
  });

  it('creates the promotion with the code upper-cased and goes back to the list', async () => {
    actions.createPromotion.mockResolvedValue({ ok: true, data: SUMMER15 });
    createForm();
    fireEvent.click(screen.getByRole('button', { name: 'Create promotion' }));

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/promotions'));
    expect(actions.createPromotion).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'SUMMER15',
        discountType: 'PERCENT',
        discountValue: 15,
        maxDiscountVnd: 20_000,
        minSubtotalVnd: 50_000,
        maxUses: null,
        perUserLimit: 1,
        isActive: true,
      }),
    );
  });

  it('shows a taken code under the code field', async () => {
    actions.createPromotion.mockResolvedValue({ ok: false, code: 'PROMO_CODE_TAKEN' });
    createForm();
    fireEvent.click(screen.getByRole('button', { name: 'Create promotion' }));

    expect(
      await screen.findByText('This code is already taken (deleted codes count too).'),
    ).toBeTruthy();
    expect(screen.getByRole('textbox', { name: /^Code/ }).getAttribute('aria-invalid')).toBe(
      'true',
    );
  });
});

describe('PromotionForm — editing', () => {
  it('sends only what changed: an emptied limit is unlimited, an emptied description cleared', async () => {
    actions.updatePromotion.mockResolvedValue({ ok: true, data: SUMMER15 });
    renderWithI18n(
      <PromotionForm
        promotion={SUMMER15}
        today="2026-06-01"
        inThirtyDays="2026-06-30"
        codeFont=""
      />,
    );
    fill(/^Description/, '');
    fill(/^Total uses/, '');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(actions.updatePromotion).toHaveBeenCalledWith(SUMMER15.id, {
      clearDescription: true,
      maxUses: null,
    });
  });

  it('shows the used count when the cap is set below it', async () => {
    actions.updatePromotion.mockResolvedValue({
      ok: false,
      code: 'PROMO_MAX_USES_BELOW_USED',
      details: { usedCount: 37 },
    });
    renderWithI18n(
      <PromotionForm
        promotion={SUMMER15}
        today="2026-06-01"
        inThirtyDays="2026-06-30"
        codeFont=""
      />,
    );
    fill(/^Total uses/, '30');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(
      await screen.findByText('37 have already been used — the cap can’t be lower.', {
        exact: false,
      }),
    ).toBeTruthy();
  });
});

const editForm = (promotion: PromotionResponseDto = SUMMER15) =>
  renderWithI18n(
    <PromotionForm
      promotion={promotion}
      today="2026-06-01"
      inThirtyDays="2026-06-30"
      codeFont=""
    />,
  );
const dialog = () => screen.getByRole('dialog', { hidden: true });

describe('PromotionForm — more of its own checks', () => {
  it('a fixed amount: needs a whole amount; no cap; bad code, minimum, start and limits refused', () => {
    renderWithI18n(<PromotionForm today="2026-06-01" inThirtyDays="2026-06-30" codeFont="" />);
    fireEvent.click(screen.getByRole('radio', { name: 'Fixed amount off' }));
    expect(screen.queryByLabelText(/^Cap/)).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: /^Code/ }), { target: { value: 'x!' } });
    fill(/^Minimum subtotal/, '');
    fill(/^Starts/, '');
    fill(/^Total uses/, '0');
    fill(/^Per customer/, '0');
    fireEvent.click(screen.getByRole('button', { name: 'Create promotion' }));

    expect(screen.getByText('Use 3–32 letters and digits.')).toBeTruthy();
    expect(screen.getAllByText('Enter a whole amount in ₫.')).toHaveLength(2);
    expect(screen.getByText('Choose a date and time.')).toBeTruthy();
    expect(screen.getAllByText('Enter a whole number, 1 or more.')).toHaveLength(2);
  });

  it('a fixed amount over the price limit, a zero cap, a long description, no end', () => {
    createForm();
    fill(/^Cap/, '0');
    fill(/^Description/, 'a'.repeat(400));
    fill(/^Ends/, '');
    fireEvent.click(screen.getByRole('button', { name: 'Create promotion' }));
    expect(screen.getByText('Enter a whole amount in ₫.')).toBeTruthy();
    expect(screen.getByText(/^Up to \d+ characters\.$/)).toBeTruthy();
    expect(screen.getByText('Choose a date and time.')).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: 'Fixed amount off' }));
    fill('Amount', '99999999');
    fireEvent.click(screen.getByRole('button', { name: 'Create promotion' }));
    expect(screen.getAllByText('Enter a whole amount in ₫.').length).toBeGreaterThan(0);
  });

  it('previews what customers see, with the minimum', () => {
    createForm();
    expect(screen.getByText(/^Customers see: .*on orders from/)).toBeTruthy();
  });

  it('shows any other refusal as the form’s error', async () => {
    actions.createPromotion.mockResolvedValue({ ok: false, code: 'INTERNAL' });
    createForm();
    fireEvent.click(screen.getByRole('button', { name: 'Create promotion' }));
    expect(await screen.findByRole('alert', { name: '' })).toBeTruthy();
  });
});

describe('PromotionForm — editing, more', () => {
  it('sends a new description, end, per-customer limit and Active; then says saved', async () => {
    actions.updatePromotion.mockResolvedValue({ ok: true, data: SUMMER15 });
    editForm({
      ...SUMMER15,
      maxDiscountVnd: null,
      maxUses: null,
      perUserLimit: null,
      description: null,
    });
    fill(/^Description/, ' Summer ');
    fill(/^Ends/, '2026-07-31T23:59');
    fill(/^Per customer/, '2');
    fireEvent.click(screen.getByRole('checkbox', { name: /^Active/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(actions.updatePromotion).toHaveBeenCalledWith(SUMMER15.id, {
      description: 'Summer',
      endsAt: expect.any(String),
      perUserLimit: 2,
      isActive: false,
    });
    expect(screen.getByText('Promotion saved')).toBeTruthy();
  });

  it('shows another refusal as the form’s error', async () => {
    actions.updatePromotion.mockResolvedValue({ ok: false, code: 'INTERNAL' });
    editForm();
    fill(/^Per customer/, '3');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert', { name: '' })).toBeTruthy();
  });

  it('deletes after the confirm, a refusal shown in the dialog first', async () => {
    actions.deletePromotion
      .mockResolvedValueOnce({ ok: false, code: 'INTERNAL' })
      .mockResolvedValueOnce({ ok: true, data: undefined });
    editForm({
      ...SUMMER15,
      discountType: 'FIXED',
      discountValue: 10_000,
      maxDiscountVnd: null,
    } as PromotionResponseDto);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await press(within(dialog()).getByRole('button', { name: 'Delete' }));
    expect(await within(dialog()).findByRole('alert')).toBeTruthy();
    await press(within(dialog()).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/promotions'));
  });
});
