// @vitest-environment happy-dom
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithI18n } from '../../test/render';
import { InstallInvitation } from './InstallInvitation';

const standalone = (matches: boolean) =>
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches } as MediaQueryList);
const userAgent = (ua: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
const offerInstall = () => {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn().mockResolvedValue(undefined),
  });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
};

beforeEach(() => {
  localStorage.clear();
  standalone(false);
  userAgent('Mozilla/5.0 (Linux; Android 14)');
});
afterEach(() => vi.restoreAllMocks());

describe('InstallInvitation', () => {
  it('waits for the browser’s install offer, then installs and stays dismissed', async () => {
    renderWithI18n(<InstallInvitation />);
    expect(screen.queryByRole('heading')).toBeNull();
    const event = offerInstall();
    expect(event.defaultPrevented).toBe(true);
    expect(
      screen.getByText('Next time, your usual is two taps away — it opens like an app.'),
    ).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    });
    expect(event.prompt).toHaveBeenCalled();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(localStorage.getItem('bl_install_dismissed')).toBe('1');
  });

  it('gives iPhone users the Share steps, inline, and “Got it” dismisses', () => {
    userAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)');
    renderWithI18n(<InstallInvitation variant="inline" />);
    expect(screen.getByText('Tap Share in Safari’s toolbar')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('stays hidden once dismissed, or when already installed', () => {
    localStorage.setItem('bl_install_dismissed', '1');
    const { unmount } = renderWithI18n(<InstallInvitation />);
    offerInstall();
    expect(screen.queryByRole('heading')).toBeNull();
    unmount();
    localStorage.clear();
    standalone(true);
    renderWithI18n(<InstallInvitation />);
    offerInstall();
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('still closes when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    renderWithI18n(<InstallInvitation />);
    offerInstall();
    fireEvent.click(screen.getByRole('button', { name: 'No thanks' }));
    expect(screen.queryByRole('heading')).toBeNull();
  });
});
