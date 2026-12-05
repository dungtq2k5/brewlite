// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import type {
  AdminCategoryResponseDto,
  AdminProductResponseDto,
  AdminToppingResponseDto,
} from '@brewlite/api-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { press, renderWithI18n } from '../../../test/render';
import { ProductEditor } from './ProductEditor';

const actions = vi.hoisted(() => ({
  clearProductImage: vi.fn(),
  createProduct: vi.fn(),
  deleteProduct: vi.fn(),
  liveCategories: vi.fn(),
  replaceSizes: vi.fn(),
  replaceToppings: vi.fn(),
  restoreProduct: vi.fn(),
  setProductImage: vi.fn(),
  updateProduct: vi.fn(),
}));
vi.mock('@/actions/admin/products', () => actions);
const toppingActions = vi.hoisted(() => ({ liveToppings: vi.fn() }));
vi.mock('@/actions/admin/toppings', () => toppingActions);
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const COFFEE = {
  id: '01a24176-0000-7000-8000-000000000001',
  name: { en: 'Coffee', vi: 'Cà phê' },
} as AdminCategoryResponseDto;
const TEA = {
  ...COFFEE,
  id: '01a24176-0000-7000-8000-000000000002',
  name: { en: 'Tea', vi: 'Trà' },
};
const PEARLS = {
  id: '01a24176-0000-7000-8000-0000000000a1',
  name: { en: 'Pearls', vi: 'Trân châu' },
  priceVnd: 8000,
  deletedAt: null,
} as AdminToppingResponseDto;
const LATTE = {
  id: '01a24176-0000-7000-8000-0000000000b1',
  categoryId: COFFEE.id,
  categoryName: COFFEE.name,
  name: { en: 'Latte', vi: 'Latte' },
  description: null,
  basePriceVnd: 45_000,
  sortOrder: 10,
  sizes: [{ size: 'M', priceDeltaVnd: 0 }],
  toppingIds: [PEARLS.id],
  imageUrl: null,
  isAvailable: true,
  stockQty: null,
  deletedAt: null,
} as unknown as AdminProductResponseDto;

const ok = (data?: unknown) => ({ ok: true, data });
const refused = (code: string, details?: unknown) => ({ ok: false, code, details });

function editor(props: Partial<Parameters<typeof ProductEditor>[0]> = {}) {
  return renderWithI18n(
    <ProductEditor categories={[COFFEE, TEA]} toppings={[PEARLS]} nextSortOrder={20} {...props} />,
  );
}
const english = () => screen.getAllByLabelText('English')[0]!;
const click = (name: string | RegExp) => press(screen.getByRole('button', { name }));

beforeEach(() => vi.clearAllMocks());

describe('ProductEditor — a new product', () => {
  it('runs its own checks first and counts what to fix', async () => {
    editor();
    await click('Create product');

    expect(screen.getByText('Choose a category.')).toBeTruthy();
    expect(screen.getByText('Enter a base price.')).toBeTruthy();
    expect(screen.getByText('Offer at least one size.')).toBeTruthy();
    expect(screen.getByText(/things to fix before saving/)).toBeTruthy();
    expect(actions.createProduct).not.toHaveBeenCalled();
  });

  it('creates it and opens its page; a refused photo is carried along as a notice', async () => {
    actions.createProduct.mockResolvedValue(ok({ ...LATTE, id: 'new-id' }));
    actions.setProductImage.mockResolvedValue(refused('UPLOAD_FAILED'));
    const { container } = editor();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: COFFEE.id } });
    fireEvent.change(english(), { target: { value: 'Latte' } });
    fireEvent.change(screen.getAllByLabelText('Tiếng Việt')[0]!, { target: { value: 'Latte' } });
    fireEvent.change(container.querySelector('input[inputmode="numeric"][required]')!, {
      target: { value: '45.000' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: 'M' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Pearls/ }));
    const file = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    fireEvent.change(file, {
      target: { files: [new File(['x'], 'p.jpg', { type: 'image/jpeg' })] },
    });
    await click('Create product');

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/admin/products/new-id?notice=photoFailed'),
    );
    expect(actions.createProduct).toHaveBeenCalledWith(
      expect.objectContaining({
        categoryId: COFFEE.id,
        basePriceVnd: 45_000,
        toppingIds: [PEARLS.id],
      }),
    );
  });

  it('shows the notice it was opened with', async () => {
    editor({ product: LATTE, notice: 'created' });
    expect(screen.getByText('Product created')).toBeTruthy();
  });
});

describe('ProductEditor — saving an existing product', () => {
  it('saves only the changed section and says so', async () => {
    actions.updateProduct.mockResolvedValue(ok(LATTE));
    editor({ product: LATTE });
    fireEvent.change(english(), { target: { value: 'Caffè latte' } });
    await click('Save changes');

    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(actions.updateProduct).toHaveBeenCalledWith(LATTE.id, {
      name: { en: 'Caffè latte', vi: 'Latte' },
    });
    expect(actions.replaceSizes).not.toHaveBeenCalled();
    expect(screen.getByText('All changes saved')).toBeTruthy();
  });

  it('puts a taken name under the name, not on the section', async () => {
    actions.updateProduct.mockResolvedValue(refused('PRODUCT_NAME_TAKEN', { locale: 'vi' }));
    editor({ product: LATTE });
    fireEvent.change(english(), { target: { value: 'Mocha' } });
    await click('Save changes');

    expect(
      await screen.findByText('Another product already uses this Vietnamese name.'),
    ).toBeTruthy();
    expect(screen.getByText(/1 things? to fix/)).toBeTruthy();
  });

  it('names the deleted topping and the deleted category, and keeps the other sections saved', async () => {
    actions.replaceSizes.mockResolvedValue(ok());
    actions.replaceToppings.mockResolvedValue(refused('RESOURCE_REFERENCE_INVALID'));
    toppingActions.liveToppings.mockResolvedValue(ok([{ ...PEARLS, deletedAt: '2026-06-01' }]));
    editor({ product: { ...LATTE, toppingIds: [] } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'L' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Pearls/ }));
    await click('Save changes');

    expect(await screen.findByText(/Sizes saved/)).toBeTruthy();
    expect(
      screen.getByText(
        'Toppings didn’t save — “Pearls” was deleted meanwhile. Untick it and save again.',
      ),
    ).toBeTruthy();

    actions.updateProduct.mockResolvedValue(
      refused('RESOURCE_REFERENCE_INVALID', { field: 'categoryId' }),
    );
    actions.liveCategories.mockResolvedValue(ok([TEA]));
    actions.replaceToppings.mockResolvedValue(ok());
    fireEvent.change(screen.getByRole('combobox'), { target: { value: TEA.id } });
    await click('Save changes');
    expect(
      (await screen.findAllByText('That category was deleted meanwhile — choose another.')).length,
    ).toBeGreaterThan(0);
  });

  it('retries a failed section alone, and discard puts the form back', async () => {
    actions.updateProduct.mockResolvedValueOnce(refused('INTERNAL_ERROR'));
    editor({ product: LATTE });
    fireEvent.change(english(), { target: { value: 'Flat white' } });
    await click('Save changes');
    await screen.findByText(/Basics didn’t save/);

    actions.updateProduct.mockResolvedValueOnce(ok(LATTE));
    await click('Retry Basics');
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());

    fireEvent.change(english(), { target: { value: 'Cortado' } });
    await click('Discard');
    expect((english() as HTMLInputElement).value).toBe('Flat white');
  });
});

describe('ProductEditor — delete and restore', () => {
  it('deletes after the confirm, showing a refusal in the dialog first', async () => {
    actions.deleteProduct
      .mockResolvedValueOnce(refused('INTERNAL_ERROR'))
      .mockResolvedValueOnce(ok());
    editor({ product: LATTE });
    await click('Delete product');
    await click('Delete');
    expect(await screen.findByRole('alert', { name: '' })).toBeTruthy();
    await click('Delete');
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/admin/products'));
  });

  it('says to restore the category first when it is deleted, else restores', async () => {
    const gone = { ...LATTE, deletedAt: '2026-06-01T00:00:00.000Z' } as AdminProductResponseDto;
    actions.restoreProduct
      .mockResolvedValueOnce(refused('INVALID_STATE', { status: 'CATEGORY_DELETED' }))
      .mockResolvedValueOnce(refused('INTERNAL_ERROR'))
      .mockResolvedValueOnce(ok());
    editor({ product: gone });
    await click('Restore product');
    expect(await screen.findByText(/its category “Coffee” is deleted/)).toBeTruthy();
    await click('Restore product');
    await waitFor(() => expect(screen.queryByText(/its category/)).toBeNull());
    await click('Restore product');
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });
});
