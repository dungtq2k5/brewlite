// @vitest-environment happy-dom
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AdminCategoryResponseDto } from '@brewlite/api-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { press, renderWithI18n } from '../../../test/render';
import { CategoriesView } from './CategoriesView';

const actions = vi.hoisted(() => ({
  createCategory: vi.fn(),
  deleteCategory: vi.fn(),
  reorderCategories: vi.fn(),
  restoreCategory: vi.fn(),
  updateCategory: vi.fn(),
}));
vi.mock('@/actions/admin/categories', () => actions);
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const cat = (id: string, en: string, sortOrder: number, extra = {}) =>
  ({
    id,
    name: { en, vi: `${en} vi` },
    sortOrder,
    isActive: true,
    deletedAt: null,
    ...extra,
  }) as AdminCategoryResponseDto;
const COFFEE = cat('c1', 'Coffee', 10);
const TEA = cat('c2', 'Tea', 20, { isActive: false });
const ok = { ok: true, data: undefined };
const refused = (code: string, details?: unknown) => ({ ok: false, code, details });
const click = (name: string | RegExp, root: HTMLElement = document.body) =>
  press(within(root).getAllByRole('button', { name })[0]!);
const dialog = () => screen.getByRole('dialog', { hidden: true });

function view(deleted = false, categories = [COFFEE, TEA]) {
  return renderWithI18n(
    <CategoriesView categories={categories} counts={{ c1: 3 }} deleted={deleted} />,
  );
}

beforeEach(() => vi.clearAllMocks());

describe('CategoriesView', () => {
  it('lists the order, the status and the product counts; says when empty', async () => {
    const { unmount } = view();
    const rows = screen.getAllByRole('row').slice(1);
    expect(within(rows[0]!).getByText('Coffee')).toBeTruthy();
    expect(within(rows[0]!).getByText('Active')).toBeTruthy();
    expect(within(rows[1]!).getByText('Hidden')).toBeTruthy();
    unmount();
    view(true, []);
    expect(screen.getByText('No deleted categories.')).toBeTruthy();
  });

  it('creates a category: names checked first, a taken name under its field', async () => {
    actions.createCategory
      .mockResolvedValueOnce(refused('CATEGORY_NAME_TAKEN', { locale: 'en' }))
      .mockResolvedValueOnce(refused('INTERNAL'))
      .mockResolvedValueOnce(ok);
    view();
    await click('New category');
    await click('Create category', dialog());
    expect(actions.createCategory).not.toHaveBeenCalled();

    fireEvent.change(within(dialog()).getByLabelText('English'), { target: { value: 'Juice' } });
    fireEvent.change(within(dialog()).getByLabelText('Tiếng Việt'), {
      target: { value: 'Nước ép' },
    });
    fireEvent.change(within(dialog()).getByLabelText('Sort order'), { target: { value: '-1' } });
    fireEvent.click(within(dialog()).getByLabelText('Active — shown on the menu'));
    await click('Create category', dialog());
    expect(
      await screen.findByText('Another category already uses this English name.'),
    ).toBeTruthy();
    expect(actions.createCategory).toHaveBeenCalledWith({
      name: { en: 'Juice', vi: 'Nước ép' },
      sortOrder: 1, // digits only: the sign is dropped as typed
      isActive: false,
    });
    await click('Create category', dialog());
    expect(await within(dialog()).findByRole('alert')).toBeTruthy();
    await click('Create category', dialog());
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it('edits a category', async () => {
    actions.updateCategory.mockResolvedValue(ok);
    view();
    await click('Edit');
    await click('Save', dialog());
    await waitFor(() =>
      expect(actions.updateCategory).toHaveBeenCalledWith('c1', {
        name: COFFEE.name,
        sortOrder: 10,
        isActive: true,
      }),
    );
  });

  it('refuses to delete a category that still has products, with a link to them', async () => {
    actions.deleteCategory
      .mockResolvedValueOnce(refused('CATEGORY_IN_USE'))
      .mockResolvedValueOnce(refused('INTERNAL'))
      .mockResolvedValueOnce(ok);
    view();
    await click('Delete');
    await click('Delete', dialog());
    expect(await within(dialog()).findByText(/still has 3 products/)).toBeTruthy();
    expect(
      within(dialog()).getByRole('link', { name: 'see Coffee products' }).getAttribute('href'),
    ).toBe('/admin/products?categoryId=c1');
    await click('Delete', dialog());
    await waitFor(() => expect(within(dialog()).queryByText(/still has/)).toBeNull());
    await click('Delete', dialog());
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it('restores, or says a live category has the name', async () => {
    actions.restoreCategory
      .mockResolvedValueOnce(refused('CATEGORY_NAME_TAKEN'))
      .mockResolvedValueOnce(refused('INTERNAL'))
      .mockResolvedValueOnce(ok);
    view(true, [cat('c3', 'Juice', 30, { deletedAt: '2026-06-01' })]);
    await click('Restore');
    expect(await screen.findByText(/Can’t restore “Juice”/)).toBeTruthy();
    await click('Restore');
    await waitFor(() => expect(screen.queryByText(/Can’t restore/)).toBeNull());
    await click('Restore');
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it('moves a row with the keyboard and saves the new order; a failed save puts it back', async () => {
    actions.reorderCategories.mockResolvedValueOnce(refused('INTERNAL')).mockResolvedValueOnce(ok);
    view();
    const rows = screen.getAllByRole('row').slice(1);
    rows.forEach((row, i) => {
      row.getBoundingClientRect = () =>
        ({
          top: i * 50,
          bottom: i * 50 + 50,
          left: 0,
          right: 500,
          width: 500,
          height: 50,
          x: 0,
          y: i * 50,
        }) as DOMRect;
    });
    const move = async () => {
      const grip = screen.getByRole('button', { name: 'Move Coffee' });
      grip.focus();
      // dnd-kit attaches its key listener a tick after the pick-up.
      for (const code of ['Space', 'ArrowDown', 'Space']) {
        await act(async () => {
          fireEvent.keyDown(grip, { code });
          await new Promise((r) => setTimeout(r, 0));
        });
      }
    };
    await move();
    expect(
      await screen.findByText('Couldn’t save the new order — the list is back as it was.'),
    ).toBeTruthy();
    expect(actions.reorderCategories).toHaveBeenCalled();
    await move();
    await waitFor(() => expect(actions.reorderCategories).toHaveBeenCalledTimes(2));
  });
});
