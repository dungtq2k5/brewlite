import type { Page } from '@playwright/test';
import {
  adminToken,
  api,
  expect,
  PASSWORD,
  resetRateLimits,
  seedPassword,
  signIn,
  staffToken,
  statusOf,
  test,
} from '../support';
import {
  balanceOf,
  cartLines,
  customer,
  earnPoints,
  fakeProvider,
  FRAME_LINES,
  heroDismissed,
  holdServerActions,
  placeOrder,
  vietnamese,
  withCart,
} from './data';
import { look } from './look';
import { VIEWPORT } from './states';

// Account and sign-in (D03, D06). Each row follows its frame's *Reach* annotation, with the
// frame's data: a cart of three items where the frame's header counts three, the frames' name
// (Nguyễn Lan Anh) and, on the sign-in and register pages, the email they show —
// lananh@example.com, an e2e account made once and put back active and unlocked around every row
// that locks or deactivates it. Other rows register fresh customers; emails, initials, ledger
// order numbers and dates are masked through their `data-variable` hooks.
test.beforeEach(async ({ page, baseURL }) => {
  await page.addInitScript(() => localStorage.setItem('bl_install_dismissed', '1'));
  await heroDismissed(page.context(), baseURL!);
});

const NAME = 'Nguyễn Lan Anh';
const LAN_ANH = 'lananh@example.com';
/** Ten characters, as the password frames' dots count. */
const TYPED = { current: 'Lananh2026', next: 'Caphe-sua1' } as const;
const STRIPE = 'payment runs with Stripe, not the fake provider — points are earned by paying';

/** The three items the frames' headers count. */
const threeItems = () => cartLines(FRAME_LINES.map((l) => ({ ...l, quantity: 1 })));
// Next's route announcer is an empty role=alert; the page's own messages have text.
const alertOf = (page: Page) => page.getByRole('alert').filter({ hasText: /\S/ });
const heading = (page: Page, name: string) =>
  expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
/** A fresh address for a row that fills the `AUTH` bucket — keyed by address (and email). */
const address = () => {
  const [a, b] = crypto.getRandomValues(new Uint8Array(2));
  return `198.18.${a}.${(b! % 254) + 1}`;
};

/** lananh@example.com, made if missing, then active and unlocked; its id. */
async function lanAnh(admin: string) {
  await api('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email: LAN_ANH, password: PASSWORD, fullName: NAME }),
  }); // 201 the first time, EMAIL_TAKEN after
  let id: string | undefined;
  for (const deleted of ['false', 'true']) {
    const { body } = await api<{ data: { id: string; email: string }[] }>(
      `/admin/users?q=${encodeURIComponent(LAN_ANH)}&deleted=${deleted}`,
      { token: admin },
    );
    id ??= body.data.find((u) => u.email === LAN_ANH)?.id;
  }
  if (!id) throw new Error(`${LAN_ANH} is not in the admin list`);
  await api(`/admin/users/${id}/restore`, { method: 'POST', token: admin }); // INVALID_STATE when active
  await api(`/admin/users/${id}/unlock`, { method: 'POST', token: admin });
  return id;
}

/** Runs `body` with lananh@example.com changed by `change` (admin API), put back whatever happens. */
async function withLanAnh(
  change: (id: string, admin: string) => Promise<void>,
  body: () => Promise<void>,
) {
  const admin = await adminToken();
  const id = await lanAnh(admin);
  try {
    await change(id, admin);
    await body();
  } finally {
    await lanAnh(admin);
  }
}

async function login(page: Page, email: string, password: string) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

async function registerForm(page: Page, password: string) {
  await page.getByLabel('Full name').fill(NAME);
  await page.getByLabel('Email').fill(LAN_ANH);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
}

/** Ten sign-in attempts from `ip` — `AUTH` holds ten, so the page's next one is refused. */
async function exhaustAuth(ip: string) {
  for (let i = 0; i < 10; i++)
    await api('/auth/login', {
      method: 'POST',
      headers: { 'X-Forwarded-For': ip },
      body: JSON.stringify({ email: LAN_ANH, password: 'wrong-pass' }),
    });
}

/** The page at the guest sign-in or register form, with the frames' three items in the cart. */
async function guestAt(page: Page, path: string) {
  await withCart(page, await threeItems());
  await page.goto(path);
}

/**
 * A Google account through the auth emulator's popup (as `password.spec.ts`), named as the
 * frames. `unverified` rewrites the emulator's sign-in to say the Google email is not verified.
 */
async function google(page: Page, { unverified = false } = {}) {
  if (unverified)
    await page.context().route('**/accounts:signInWithIdp*', (route) =>
      route.continue({
        postData: route
          .request()
          .postData()!
          .replace('%22email_verified%22%3Atrue', '%22email_verified%22%3Afalse'),
      }),
    );
  const popupPromise = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  const popup = await popupPromise;
  await popup.waitForLoadState();
  await popup.getByRole('button', { name: /Add new account/i }).click();
  // The emulator's form: Email, then Display name (a hidden duplicate input carries each label).
  await popup.getByRole('textbox').nth(0).fill(`google-${crypto.randomUUID()}@example.com`);
  await popup.getByRole('textbox').nth(1).fill(NAME);
  await popup.getByRole('button', { name: /Sign in with Google\.com/i }).click();
}

// ---- The account page ----

/**
 * The profile frames' ledger, oldest first: +6, +6 (that order refunded by the counter: −6),
 * +9, +21 — each a fake-paid order. The balance it ends on.
 */
async function frameLedger(token: string, before = 0) {
  let balance = before;
  const earn = async (points: number) => {
    resetRateLimits(); // each earn reads the whole menu and signs the counter in
    const id = await earnPoints(token, points, balance);
    expect(id, STRIPE).toBeTruthy();
    balance += points;
    return id as string;
  };
  await earn(6);
  const refunded = await earn(6);
  const cancelled = await api(`/staff/orders/${refunded}/cancel`, {
    method: 'POST',
    token: await staffToken(),
    body: JSON.stringify({ note: 'Out of oat milk' }),
  });
  expect(cancelled.status).toBe(200);
  await expect.poll(async () => (await statusOf(refunded, token)).refundStatus).toBe('REFUNDED');
  balance -= 6;
  await expect.poll(() => balanceOf(token)).toBe(balance);
  await earn(9);
  await earn(21);
  resetRateLimits();
  return balance;
}

test.describe('with points', () => {
  let fake = false;
  test.beforeAll(async () => {
    fake = await fakeProvider();
  });
  test.beforeEach(() => test.skip(!fake, STRIPE));

  test('account-profile', async ({ page }) => {
    test.setTimeout(120_000); // four paid orders and a refund
    const { token } = await customer(page, NAME);
    await frameLedger(token);
    await page.goto('/account');
    await heading(page, 'Account');
    await expect(page.getByRole('main').getByText('Lifetime earned · 42')).toBeVisible();
    await expect(page.getByRole('link', { name: /^Reversed — order #\d+ refunded/ })).toBeVisible();
    await look(page, 'account-profile');
  });

  test('account-profile-vi', async ({ page, baseURL }) => {
    test.setTimeout(120_000);
    const { token } = await customer(page, NAME);
    await frameLedger(token);
    await vietnamese(page.context(), baseURL!);
    await page.goto('/account');
    await heading(page, 'Tài khoản');
    await expect(page.getByRole('main').getByText('Tổng đã nhận · 42')).toBeVisible();
    await look(page, 'account-profile-vi');
  });

  test('account-points-spending', async ({ page }) => {
    test.setTimeout(150_000);
    const { token } = await customer(page, NAME);
    // The frame spends 60 points after the profile's ledger, which holds 36: one more paid order
    // first (its row is the oldest, at the foot) makes 60.
    resetRateLimits();
    expect(await earnPoints(token, 24), STRIPE).toBeTruthy();
    expect(await frameLedger(token, 24)).toBe(60);
    const order = await placeOrder(token, { pointsToRedeem: 60 });
    await api(`/orders/${order.id}/cancel`, { method: 'POST', token });
    await expect.poll(() => balanceOf(token)).toBe(60);
    await page.goto('/account');
    await expect(page.getByRole('link', { name: /^Spent on order #\d+/ })).toBeVisible();
    await expect(
      page.getByRole('link', { name: /^Returned — order #\d+ cancelled/ }),
    ).toBeVisible();
    await look(page, 'account-points-spending');
  });
});

test('account-no-points', async ({ page }) => {
  await customer(page, NAME);
  await page.goto('/account');
  await heading(page, 'Account');
  await expect(page.getByText('No points yet — your first paid order starts them.')).toBeVisible();
  await look(page, 'account-no-points');
});

/** The account page, scrolled so the *Sign-in* section sits under the header (the frames' crop). */
async function atSignIn(page: Page, open: string, section = 'Sign-in') {
  await page.goto('/account');
  await page.getByRole('button', { name: open }).click();
  await toSignIn(page, section);
}
async function toSignIn(page: Page, section = 'Sign-in') {
  // As high as the section goes — but never past the profile's email, whose mask (the box of a
  // masked element) would otherwise be painted over the sticky header it scrolled under.
  const email = await page.getByRole('textbox', { name: 'Email' }).elementHandle();
  await page.getByRole('heading', { level: 2, name: section, exact: true }).evaluate((h, input) => {
    const header = document.querySelector('header')!.getBoundingClientRect().bottom;
    const below = (el: Element, gap: number) =>
      el.getBoundingClientRect().top + window.scrollY - header - gap;
    window.scrollTo(0, Math.min(below(h, 24), below(input!, 0)));
  }, email);
}
const scrolled = { keepScroll: true };
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });

test('account-password-form', async ({ page }) => {
  await customer(page, NAME);
  await atSignIn(page, 'Change password');
  await expect(page.getByRole('button', { name: 'Update password' })).toBeDisabled();
  await look(page, 'account-password-form', scrolled);
});

test('account-password-set-form', async ({ page }) => {
  test.setTimeout(60_000); // the emulator's popup
  await page.goto('/login');
  await google(page);
  await expect(page.getByRole('button', { name: 'account menu' })).toBeVisible({ timeout: 15_000 });
  await atSignIn(page, 'Set a password');
  await expect(page.getByRole('main').getByText('You sign in with Google')).toBeVisible();
  await expect(field(page, 'Current password')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Set password' })).toBeDisabled();
  await look(page, 'account-password-set-form', scrolled);
});

test('account-password-typing', async ({ page }) => {
  await customer(page, NAME);
  await atSignIn(page, 'Change password');
  await field(page, 'Current password').fill(TYPED.current);
  await field(page, 'New password').fill(TYPED.next);
  await expect(field(page, 'New password')).toBeFocused();
  await expect(page.getByRole('button', { name: 'Update password' })).toBeEnabled();
  await look(page, 'account-password-typing', scrolled);
});

test('account-password-submitting', async ({ page }) => {
  await customer(page, NAME);
  await atSignIn(page, 'Change password');
  // Changing the password is a Server Action the account page posts: held.
  const release = await holdServerActions(page, '/account');
  try {
    await field(page, 'Current password').fill(TYPED.current);
    await field(page, 'New password').fill(TYPED.next);
    await page.getByRole('button', { name: 'Update password' }).click();
    await expect(page.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    await look(page, 'account-password-submitting', scrolled);
  } finally {
    await release(); // aborts what was held: it must not reach the server later
  }
});

test('account-password-current-wrong', async ({ page }) => {
  await customer(page, NAME);
  await atSignIn(page, 'Change password');
  await field(page, 'Current password').fill('wrong-pass');
  await field(page, 'New password').fill(TYPED.next);
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByText('That isn’t your current password.')).toBeVisible();
  await expect(field(page, 'New password')).toHaveValue(TYPED.next);
  await look(page, 'account-password-current-wrong', scrolled);
});

test('account-password-too-short', async ({ page }) => {
  await customer(page, NAME);
  await atSignIn(page, 'Change password');
  await field(page, 'Current password').fill(TYPED.current);
  await field(page, 'New password').fill('abcd'); // four dots, as the frame
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByText('Use 8 or more characters.')).toBeVisible();
  await look(page, 'account-password-too-short', scrolled);
});

test('account-password-too-long', async ({ page }) => {
  await customer(page, NAME);
  await atSignIn(page, 'Change password');
  await field(page, 'Current password').fill(TYPED.current);
  await field(page, 'New password').fill('ệ'.repeat(29)); // the frame's 29 dots: 87 bytes
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByText('That password is too long — try a shorter one.')).toBeVisible();
  await look(page, 'account-password-too-long', scrolled);
});

test('account-password-changed', async ({ page }) => {
  await customer(page, NAME);
  await atSignIn(page, 'Change password');
  await field(page, 'Current password').fill(PASSWORD);
  await field(page, 'New password').fill(TYPED.next);
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(
    page.getByText('Password changed. You’ve been signed out on your other devices.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Change password' })).toBeVisible();
  await toSignIn(page); // the form closed: the page is shorter
  await look(page, 'account-password-changed', scrolled);
});

test('account-password-set', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/login');
  await google(page);
  await expect(page.getByRole('button', { name: 'account menu' })).toBeVisible({ timeout: 15_000 });
  await atSignIn(page, 'Set a password');
  await field(page, 'New password').fill(TYPED.next);
  await page.getByRole('button', { name: 'Set password' }).click();
  await expect(
    page.getByText('Password set. You can now sign in with Google or your email.'),
  ).toBeVisible();
  // Both ways in are listed now.
  await expect(
    page.getByRole('main').getByText('You sign in with email and password'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Change password' })).toBeVisible();
  await toSignIn(page); // the form closed: the page is shorter
  await look(page, 'account-password-set', scrolled);
});

test('account-password-rate-limited', async ({ page }) => {
  await customer(page, NAME);
  // The password change is limited by address alone (`AUTH`, ten in 15 minutes). Behind Caddy the
  // page's address is the socket's (a header the row sets is discarded, ADR 0033), so the bucket is
  // filled from the page itself: wrong tries until it refuses, then the frame's typed change.
  await atSignIn(page, 'Change password');
  const refused = alertOf(page);
  const attempt = async (current: string) => {
    await field(page, 'Current password').fill(current);
    await field(page, 'New password').fill(TYPED.next);
    const answered = page.waitForResponse(
      (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/account',
    );
    await page.getByRole('button', { name: 'Update password' }).click();
    await answered;
    // A wrong password is the field's error; the limit's refusal is the alert.
    await expect(refused.or(page.getByText('That isn’t your current password.'))).toBeVisible();
    return refused.isVisible();
  };
  for (let i = 0; i < 12 && !(await attempt('wrong-pass')); i++);
  await attempt(TYPED.current);
  await expect(refused).toHaveText(/^Too many attempts\. Try again in \d+ minutes?\.$/);
  await toSignIn(page); // the tries scrolled the page: back to where the frame sits
  await look(page, 'account-password-rate-limited', { ...scrolled, mask: [refused] }); // the minutes
});

test('account-password-vi', async ({ page, baseURL }) => {
  await customer(page, NAME);
  await vietnamese(page.context(), baseURL!);
  await atSignIn(page, 'Đổi mật khẩu', 'Đăng nhập');
  await field(page, 'Mật khẩu hiện tại').fill(TYPED.current);
  await field(page, 'Mật khẩu mới').fill(TYPED.next);
  await expect(page.getByRole('button', { name: 'Cập nhật mật khẩu' })).toBeEnabled();
  await look(page, 'account-password-vi', scrolled);
});

// ---- The account sheet and menu ----

/** Signed in, three items in the cart, on the menu with the account sheet open. */
async function sheetOpen(page: Page) {
  await withCart(page, await threeItems());
  await page.goto('/');
  await page.getByRole('button', { name: 'account menu' }).click();
  return page.getByRole('dialog', { name: 'Account' });
}

async function seededSignIn(page: Page, email: string) {
  await signIn(page, email, seedPassword());
  await expect(page.getByRole('button', { name: 'account menu' })).toBeVisible();
}

test('account-sheet-staff', async ({ page }) => {
  await seededSignIn(page, 'staff@brewlite.test');
  const sheet = await sheetOpen(page);
  await expect(sheet.getByRole('link', { name: 'Staff board' })).toBeVisible();
  await expect(sheet.getByRole('link', { name: 'Admin' })).toHaveCount(0);
  await look(page, 'account-sheet-staff');
});

test('account-sheet-admin', async ({ page }) => {
  await seededSignIn(page, 'admin@brewlite.test');
  const sheet = await sheetOpen(page);
  await expect(sheet.getByRole('link', { name: 'Admin' })).toBeVisible();
  await look(page, 'account-sheet-admin');
});

test('account-sign-out-confirm', async ({ page }) => {
  await customer(page, NAME);
  const sheet = await sheetOpen(page);
  await sheet.getByRole('button', { name: 'Sign out' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'Sign out?' });
  await expect(confirm).toBeVisible();
  await expect(confirm.getByRole('button', { name: 'Keep shopping' })).toBeFocused();
  await look(page, 'account-sign-out-confirm');
});

test('account-menu-desktop', async ({ page }) => {
  await seededSignIn(page, 'admin@brewlite.test');
  await page.setViewportSize(VIEWPORT[1280]); // the dropdown, opened at its own width
  const menu = await sheetOpen(page);
  await expect(menu.getByRole('link', { name: 'My orders' })).toBeFocused();
  await look(page, 'account-menu-desktop');
});

// ---- Sign in ----

test('auth-login', async ({ page }) => {
  await guestAt(page, '/login');
  await heading(page, 'Sign in');
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  await look(page, 'auth-login');
});

test('auth-login-vi', async ({ page, baseURL }) => {
  await vietnamese(page.context(), baseURL!);
  await guestAt(page, '/login');
  await heading(page, 'Đăng nhập');
  await look(page, 'auth-login-vi');
});

test('auth-login-from-checkout', async ({ page }) => {
  await guestAt(page, '/login?next=/checkout');
  await expect(
    page.getByRole('status').getByText('Sign in to place your order — your cart is saved.'),
  ).toBeVisible();
  await look(page, 'auth-login-from-checkout');
});

test('auth-login-field-errors', async ({ page }) => {
  // The frame's email, with no domain; its password field is empty by its message.
  await guestAt(page, '/login');
  await login(page, 'lananh@example', '');
  await expect(page.getByText('Enter an email like you@example.com')).toBeVisible();
  await expect(page.getByText('Enter your password')).toBeVisible();
  await look(page, 'auth-login-field-errors');
});

test('auth-login-invalid-credentials', async ({ page }) => {
  await lanAnh(await adminToken());
  await guestAt(page, '/login');
  await login(page, LAN_ANH, 'wrong-pass');
  await expect(alertOf(page)).toHaveText(
    'That email and password don’t match. Check both and try again.',
  );
  await look(page, 'auth-login-invalid-credentials');
});

test('auth-login-locked-until', async ({ page }) => {
  const until = new Date(Date.now() + 3 * 3_600_000).toISOString().replace(/\.\d+Z$/, 'Z');
  await withLanAnh(
    async (id, admin) => {
      const locked = await api(`/admin/users/${id}/lock`, {
        method: 'POST',
        token: admin,
        body: JSON.stringify({ reason: 'e2e', lockedUntil: until }),
      });
      expect(locked.status, JSON.stringify(locked.body)).toBe(200);
    },
    async () => {
      await guestAt(page, '/login');
      await login(page, LAN_ANH, PASSWORD);
      const refused = alertOf(page);
      await expect(refused).toHaveText(
        /^This account is locked until \d\d:\d\d, \d{1,2} \w{3}\. You can sign in again after that\.$/,
      );
      await look(page, 'auth-login-locked-until', { mask: [refused] }); // the unlock time
    },
  );
});

test('auth-login-locked', async ({ page }) => {
  await withLanAnh(
    async (id, admin) => {
      const locked = await api(`/admin/users/${id}/lock`, {
        method: 'POST',
        token: admin,
        body: JSON.stringify({ reason: 'e2e' }),
      });
      expect(locked.status, JSON.stringify(locked.body)).toBe(200);
    },
    async () => {
      await guestAt(page, '/login');
      await login(page, LAN_ANH, PASSWORD);
      await expect(alertOf(page)).toHaveText(
        'This account is locked until an admin unlocks it. Ask at the counter.',
      );
      await look(page, 'auth-login-locked');
    },
  );
});

test('auth-login-deactivated', async ({ page }) => {
  await withLanAnh(
    async (id, admin) => {
      const gone = await api(`/admin/users/${id}`, { method: 'DELETE', token: admin });
      expect(gone.status).toBe(204);
    },
    async () => {
      await guestAt(page, '/login');
      await login(page, LAN_ANH, PASSWORD);
      await expect(alertOf(page)).toHaveText(
        'This account has been deactivated. Ask at the counter if you think this is a mistake.',
      );
      await look(page, 'auth-login-deactivated');
    },
  );
});

test('auth-login-rate-limited', async ({ page }) => {
  const ip = address();
  try {
    await exhaustAuth(ip);
    await page.setExtraHTTPHeaders({ 'X-Forwarded-For': ip }); // the eleventh, from the page
    await guestAt(page, '/login');
    await login(page, LAN_ANH, 'wrong-pass');
    const refused = alertOf(page);
    await expect(refused).toHaveText(/^Too many attempts\. Try again in \d+ minutes?\.$/);
    await look(page, 'auth-login-rate-limited', { mask: [refused] }); // the minutes
  } finally {
    resetRateLimits();
  }
});

test('auth-login-google-refused', async ({ page }) => {
  test.setTimeout(60_000); // the emulator's popup
  await guestAt(page, '/login');
  await google(page, { unverified: true });
  await expect(alertOf(page)).toHaveText(
    'Your Google email isn’t verified yet. Verify it with Google, then try again.',
    { timeout: 15_000 },
  );
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeEnabled();
  await look(page, 'auth-login-google-refused');
});

test('auth-login-submitting', async ({ page }) => {
  await guestAt(page, '/login');
  // Signing in is a Server Action the page posts: held.
  const release = await holdServerActions(page, '/login');
  try {
    await login(page, LAN_ANH, TYPED.current);
    await expect(page.getByRole('button', { name: 'Signing in…' })).toBeDisabled();
    await look(page, 'auth-login-submitting');
  } finally {
    await release(); // aborts what was held: it must not reach the server later
  }
});

// ---- Register ----

test('auth-register', async ({ page }) => {
  await guestAt(page, '/register');
  await heading(page, 'Create an account');
  await look(page, 'auth-register');
});

test('auth-register-vi', async ({ page, baseURL }) => {
  await vietnamese(page.context(), baseURL!);
  await guestAt(page, '/register');
  await heading(page, 'Tạo tài khoản');
  await look(page, 'auth-register-vi');
});

test('auth-register-email-taken', async ({ page }) => {
  await lanAnh(await adminToken()); // the frame's email, registered
  await guestAt(page, '/register');
  await registerForm(page, PASSWORD);
  await expect(alertOf(page)).toContainText('This email already has an account.');
  await expect(alertOf(page).getByRole('link', { name: /Sign in instead/ })).toBeVisible();
  await look(page, 'auth-register-email-taken');
});

test('auth-register-too-short', async ({ page }) => {
  await guestAt(page, '/register');
  await registerForm(page, 'short1'); // the frame's six dots
  await expect(page.getByText('Use 8 or more characters.')).toBeVisible();
  await look(page, 'auth-register-too-short');
});

test('auth-register-too-long', async ({ page }) => {
  await guestAt(page, '/register');
  await registerForm(page, 'ệ'.repeat(25)); // 25 characters, 75 bytes
  await expect(page.getByText('That password is too long — try a shorter one.')).toBeVisible();
  await look(page, 'auth-register-too-long');
});

test('auth-register-rate-limited', async ({ page }) => {
  const ip = address();
  try {
    await exhaustAuth(ip); // register and sign-in share `AUTH`
    await page.setExtraHTTPHeaders({ 'X-Forwarded-For': ip });
    await guestAt(page, '/register');
    await registerForm(page, PASSWORD);
    const refused = alertOf(page);
    await expect(refused).toHaveText(/^Too many attempts\. Try again in \d+ minutes?\.$/);
    await look(page, 'auth-register-rate-limited', { mask: [refused] }); // the minutes
  } finally {
    resetRateLimits();
  }
});

test('auth-register-submitting', async ({ page }) => {
  await guestAt(page, '/register');
  const release = await holdServerActions(page, '/register');
  try {
    await registerForm(page, PASSWORD);
    await expect(page.getByRole('button', { name: 'Creating account…' })).toBeDisabled();
    await look(page, 'auth-register-submitting');
  } finally {
    await release(); // aborts what was held: it must not reach the server later
  }
});
