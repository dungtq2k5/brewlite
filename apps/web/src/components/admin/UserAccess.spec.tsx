// @vitest-environment happy-dom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AdminUserResponseDto } from '@brewlite/api-client';
import { businessDay, endOfBusinessDay } from '@brewlite/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { press, renderWithI18n } from '../../../test/render';
import { UserAccess } from './UserAccess';

const actions = vi.hoisted(() => ({
  changeRole: vi.fn(),
  deactivateUser: vi.fn(),
  lockUser: vi.fn(),
  restoreUser: vi.fn(),
  unlockUser: vi.fn(),
}));
vi.mock('@/actions/admin/users', () => actions);
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const LINH = {
  id: 'u1',
  fullName: 'Linh',
  role: 'CUSTOMER',
  lockReason: null,
  deletedAt: null,
} as unknown as AdminUserResponseDto;
const dialog = () => screen.getByRole('dialog', { hidden: true });
const inDialog = (name: string) => within(dialog()).getByRole('button', { name });
const ok = { ok: true, data: undefined };

beforeEach(() => vi.clearAllMocks());

describe('UserAccess — lock', () => {
  it('needs a reason and an end date from today to a year out', async () => {
    actions.lockUser.mockResolvedValue(ok);
    renderWithI18n(<UserAccess user={LINH} status={{ kind: 'active' }} isSelf={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lock account…' }));
    const until = dialog().querySelector('input[type="date"]')!;

    fireEvent.change(until, { target: { value: '2000-01-01' } });
    fireEvent.click(inDialog('Lock account'));
    expect(within(dialog()).getByText('Give a reason.')).toBeTruthy();
    expect(within(dialog()).getByText('Choose a date from today on.')).toBeTruthy();

    fireEvent.change(within(dialog()).getByRole('textbox'), { target: { value: ' Abuse ' } });
    fireEvent.change(until, { target: { value: '2999-01-01' } });
    fireEvent.click(inDialog('Lock account'));
    expect(within(dialog()).getByText('Choose a date within 365 days.')).toBeTruthy();

    const day = businessDay(new Date(Date.now() + 10 * 86_400_000));
    fireEvent.change(until, { target: { value: day } });
    fireEvent.click(inDialog('Lock account'));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(actions.lockUser).toHaveBeenCalledWith('u1', {
      reason: 'Abuse',
      lockedUntil: endOfBusinessDay(day).toISOString(),
    });
  });

  it('locks until unlocked when no date is given; a refusal shows in the dialog', async () => {
    actions.lockUser.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce(ok);
    renderWithI18n(<UserAccess user={LINH} status={{ kind: 'active' }} isSelf={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lock account…' }));
    fireEvent.change(within(dialog()).getByRole('textbox'), { target: { value: 'Abuse' } });
    fireEvent.click(inDialog('Lock account'));
    expect(await within(dialog()).findByRole('alert')).toBeTruthy();
    await press(inDialog('Lock account'));
    await waitFor(() =>
      expect(actions.lockUser).toHaveBeenLastCalledWith('u1', { reason: 'Abuse' }),
    );
  });

  it('shows a lock with no end, and an unlock refusal under the section', async () => {
    actions.unlockUser.mockResolvedValue({ ok: false, code: 'INTERNAL' });
    renderWithI18n(
      <UserAccess
        user={{ ...LINH, lockReason: 'Abuse' } as AdminUserResponseDto}
        status={{ kind: 'locked', until: null }}
        isSelf={false}
      />,
    );
    expect(screen.getByText('Until an admin unlocks it')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});

describe('UserAccess — role, deactivate, restore', () => {
  it('changes the role to the one chosen', async () => {
    actions.changeRole.mockResolvedValue(ok);
    renderWithI18n(<UserAccess user={LINH} status={{ kind: 'active' }} isSelf={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Change role…' }));
    fireEvent.click(within(dialog()).getByLabelText('Admin'));
    fireEvent.click(within(dialog()).getAllByRole('button')[1]!);
    await waitFor(() => expect(actions.changeRole).toHaveBeenCalledWith('u1', { role: 'ADMIN' }));
  });

  it('deactivates, and restores a deactivated account', async () => {
    actions.deactivateUser.mockResolvedValue(ok);
    actions.restoreUser.mockResolvedValue(ok);
    const { unmount } = renderWithI18n(
      <UserAccess user={LINH} status={{ kind: 'active' }} isSelf={false} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Deactivate…' }));
    fireEvent.click(within(dialog()).getAllByRole('button')[1]!);
    await waitFor(() => expect(actions.deactivateUser).toHaveBeenCalledWith('u1'));
    unmount();

    renderWithI18n(
      <UserAccess
        user={{ ...LINH, deletedAt: '2026-06-01T00:00:00.000Z' } as AdminUserResponseDto}
        status={{ kind: 'deactivated' }}
        isSelf={false}
      />,
    );
    expect(screen.getByText('Deactivated — restore the account first.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Restore account' }));
    await waitFor(() => expect(actions.restoreUser).toHaveBeenCalledWith('u1'));
  });
});
