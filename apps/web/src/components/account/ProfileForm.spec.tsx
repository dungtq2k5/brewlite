// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { press, renderWithI18n } from '../../../test/render';
import { ProfileForm } from './ProfileForm';

const actions = vi.hoisted(() => ({ updateProfile: vi.fn() }));
vi.mock('@/actions/account', () => actions);
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('../Toast', () => ({ useToast: () => toast }));
vi.mock('../LanguageSwitch', () => ({ LanguageSwitch: () => null }));

beforeEach(() => vi.clearAllMocks());

describe('ProfileForm', () => {
  it('saves a changed name, saying so; a refusal keeps the name and says it failed', async () => {
    actions.updateProfile
      .mockResolvedValueOnce({ ok: false, code: 'INTERNAL' })
      .mockResolvedValueOnce({ ok: true, data: undefined });
    renderWithI18n(<ProfileForm fullName="Linh" email="linh@example.test" />);
    const save = screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/^Full name/), { target: { value: '   ' } });
    expect(save.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText(/^Full name/), { target: { value: 'Linh Tran' } });
    await press(save);
    expect(await screen.findByText('Couldn’t save your name. Try again.')).toBeTruthy();

    await press(save);
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ message: 'Saved' }));
    expect(router.refresh).toHaveBeenCalled();
    expect(actions.updateProfile).toHaveBeenLastCalledWith('Linh Tran');
    expect(screen.queryByText('Couldn’t save your name. Try again.')).toBeNull();
  });
});
