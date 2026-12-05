/**
 * The state map (D08 handoff §4) as data: every designed state the screens suite draws, at the
 * widths its Figma frames exist for. `frame` is the frame's height — taller than the viewport
 * means the baseline is the full page (handoff §3.4). A width with no frame (`null`) is still
 * baselined, and marked *no frame* in the review. A `skip` carries its reason.
 *
 * `states.test.ts` holds this list and the specs together: every drawn state has exactly one
 * `look()`, and every `look()` names a state here.
 *
 * Plain, erasable TypeScript (no enums): `review.mjs` imports it with Node's type stripping.
 */
export type Width = 390 | 1024 | 1280;

/** The viewport each width is drawn at. */
export const VIEWPORT: Record<Width, { width: number; height: number }> = {
  390: { width: 390, height: 844 },
  1024: { width: 1024, height: 768 },
  1280: { width: 1280, height: 900 },
};

export interface DrawnState {
  route: string;
  /** Per width: the Figma node and its frame's height, or `null` for a width with no frame. */
  widths: Partial<Record<Width, { node: string; frame: number } | null>>;
}
export interface SkippedState {
  route: string;
  skip: string;
  widths?: Partial<Record<Width, { node: string; frame: number } | null>>;
}
export type State = DrawnState | SkippedState;

const at390 = (node: string, frame = 844) => ({ 390: { node, frame } });
const at1024 = (node: string, frame = 768) => ({ 1024: { node, frame } });
const at1280 = (node: string, frame = 800) => ({ 1280: { node, frame } });
const SERVER_FETCH = 'server-side fetch — the browser cannot hold it (handoff: not reachable)';
const GATEWAY_DOWN = 'needs the gateway down — not in the shared stack (handoff)';
const STRIPE_ONLY = 'Stripe only — the suite runs the fake provider (handoff: manual check)';
const STAFF_REFUND_AT_ONCE =
  'the fake provider refunds at once (REFUNDED ≈ 0.3 s after the staff cancel) — PENDING cannot be held';

export const STATES: Record<string, State> = {
  // Customer — menu (D02, D06, D07)
  'customer-menu-guest': {
    route: '/',
    widths: { 390: { node: '123:21', frame: 844 }, 1280: { node: '123:2740', frame: 900 } },
  },
  'customer-menu-guest-vi': {
    route: '/',
    widths: { ...at390('123:1157'), 1280: { node: '168:3546', frame: 900 } },
  },
  'customer-menu-signed-in': {
    route: '/',
    widths: { ...at390('123:1677'), 1280: { node: '168:3593', frame: 900 } },
  },
  'customer-menu-no-hero': {
    route: '/',
    widths: { ...at390('123:2180'), 1280: { node: '168:3640', frame: 900 } },
  },
  'customer-menu-scrolled': {
    route: '/',
    widths: { ...at390('48:629'), 1280: { node: '168:3687', frame: 900 } },
  },
  'customer-menu-photos': {
    route: '/',
    widths: { ...at390('48:1177'), 1280: { node: '168:3734', frame: 900 } },
  },
  'customer-menu-loading': { route: '/', skip: SERVER_FETCH, widths: at390('51:2179') },
  'customer-menu-all-sold-out': {
    route: '/',
    widths: { ...at390('123:2293'), 1280: { node: '168:3781', frame: 900 } },
  },
  'customer-menu-failed': { route: '/', skip: GATEWAY_DOWN, widths: at390('51:2758') },
  'customer-menu-added': { route: '/', widths: at390('51:2808') },
  'customer-menu-search-results': {
    route: '/',
    widths: { 390: { node: '123:2236', frame: 844 }, 1280: { node: '116:6073', frame: 900 } },
  },
  'customer-menu-search-accentless': { route: '/', widths: at390('116:4120') },
  'customer-menu-search-vi': { route: '/', widths: at390('116:4607') },
  'customer-menu-search-no-results': { route: '/', widths: at390('116:5093') },
  'customer-menu-search-no-results-vi': { route: '/', widths: at390('116:5583') },

  // Customer — product (D03)
  'customer-product-default': {
    route: '/products/[id]',
    widths: { 390: { node: '52:2800', frame: 1101 }, 1280: { node: '55:4958', frame: 900 } },
  },
  'customer-product-two-toppings': { route: '/products/[id]', widths: at390('52:2921', 1101) },
  'customer-product-two-toppings-vi': { route: '/products/[id]', widths: at390('52:3151', 1101) },
  'customer-product-topping-limit': { route: '/products/[id]', widths: at390('52:3033', 1133) },
  'customer-product-sold-out': { route: '/products/[id]', widths: at390('53:3323', 893) },
  'customer-product-one-size': { route: '/products/[id]', widths: at390('53:3411') },
  'customer-product-quantity-max': { route: '/products/[id]', widths: at390('53:3477', 907) },
  'customer-product-cart-full': { route: '/products/[id]', widths: at390('53:3587', 949) },
  'customer-product-loading': {
    route: '/products/[id]',
    skip: SERVER_FETCH,
    widths: at390('53:3700'),
  },
  'customer-product-not-found': { route: '/products/[id]', widths: at390('53:3750') },
  'customer-product-failed': {
    route: '/products/[id]',
    skip: GATEWAY_DOWN,
    widths: at390('53:3801'),
  },

  // Customer — cart (D03)
  'customer-cart-empty': {
    route: '/cart',
    widths: { ...at390('54:3523'), 1280: { node: '169:10935', frame: 900 } },
  },
  'customer-cart-guest': {
    route: '/cart',
    widths: { ...at390('54:3580'), 1280: { node: '169:11001', frame: 900 } },
  },
  'customer-cart-signed-in': {
    route: '/cart',
    widths: { ...at390('54:3687'), 1280: { node: '169:11070', frame: 900 } },
  },
  'customer-cart-signed-in-vi': { route: '/cart', widths: at390('54:3863') },
  'customer-cart-full': { route: '/cart', widths: at390('54:4042') },
  'customer-cart-undo': { route: '/cart', widths: at390('54:4982') },

  // Customer — checkout and points (D03, D06)
  'customer-checkout-loading': { route: '/checkout', widths: at390('62:21', 846) },
  'customer-checkout-quote': {
    route: '/checkout',
    widths: { ...at390('62:90', 1297), 1280: { node: '66:3858', frame: 980 } },
  },
  'customer-checkout-quote-vi': { route: '/checkout', widths: at390('62:1864', 1253) },
  'customer-checkout-promo-applied': { route: '/checkout', widths: at390('62:319', 1329) },
  'customer-checkout-promo-refused': { route: '/checkout', widths: at390('62:527', 1323) },
  'customer-checkout-line-unavailable': { route: '/checkout', widths: at390('62:736', 1425) },
  'customer-checkout-several-unavailable': { route: '/checkout', widths: at390('62:946', 1405) },
  'customer-checkout-out-of-stock': { route: '/checkout', widths: at390('62:1131', 1136) },
  'customer-checkout-total-too-low': {
    route: '/checkout',
    skip: 'not reachable with the seed — no seeded product costs under ₫15,000 (handoff)',
    widths: at390('62:1297', 1111),
  },
  'customer-checkout-placing': { route: '/checkout', widths: at390('62:1425', 1329) },
  'customer-checkout-place-refused': { route: '/checkout', widths: at390('62:1633', 1250) },
  'customer-checkout-quote-failed': { route: '/checkout', widths: at390('62:1808') },
  'customer-checkout-points-none': { route: '/checkout', widths: at390('114:21', 1113) },
  'customer-checkout-points-offer': { route: '/checkout', widths: at390('114:263', 1207) },
  'customer-checkout-points-all': {
    route: '/checkout',
    widths: { ...at390('114:473', 1286), 1280: { node: '115:1653', frame: 980 } },
  },
  'customer-checkout-points-all-vi': { route: '/checkout', widths: at390('114:1914', 1224) },
  'customer-checkout-points-fewer': { route: '/checkout', widths: at390('114:689', 1296) },
  'customer-checkout-points-capped-percent': {
    route: '/checkout',
    widths: at390('114:919', 1139),
  },
  'customer-checkout-points-capped-floor': {
    route: '/checkout',
    widths: at390('114:1105', 1004),
  },
  'customer-checkout-points-capped-balance': {
    route: '/checkout',
    widths: at390('114:1258', 1314),
  },
  'customer-checkout-points-with-promo': { route: '/checkout', widths: at390('114:1480', 1318) },
  'customer-checkout-points-balance-dropped': {
    route: '/checkout',
    widths: at390('114:1692', 1344),
  },

  // Customer — paying, tracking, history (D03, D06)
  'customer-pay-stripe': {
    route: '/orders/[id]',
    skip: STRIPE_ONLY,
    widths: at390('63:1523', 1265),
  },
  'customer-pay-stripe-vi': {
    route: '/orders/[id]',
    skip: STRIPE_ONLY,
    widths: at390('63:2639', 1247),
  },
  'customer-pay-loading': { route: '/orders/[id]', widths: at390('63:1664', 1271) },
  'customer-pay-fake': { route: '/orders/[id]', widths: at390('63:1787', 1185) },
  'customer-pay-near-deadline': { route: '/orders/[id]', widths: at390('63:1921', 1265) },
  'customer-pay-confirming': {
    route: '/orders/[id]',
    skip: 'Stripe only — the return before the webhook (handoff)',
    widths: at390('63:2050', 1001),
  },
  'customer-pay-failed': { route: '/orders/[id]', widths: at390('63:2151', 1129) },
  'customer-pay-provider-unavailable': {
    route: '/orders/[id]',
    skip: 'Stripe unreachable — not in the shared stack (handoff)',
    widths: at390('63:2282', 1129),
  },
  'customer-pay-session-closed': {
    route: '/orders/[id]',
    skip: 'Stripe only — an expired Stripe session (handoff)',
    widths: at390('63:2413', 1151),
  },
  'customer-pay-deadline-passed': { route: '/orders/[id]', widths: at390('63:2536', 896) },
  'customer-order-paid': { route: '/orders/[id]', widths: at390('64:2322', 1127) },
  'customer-order-preparing': {
    route: '/orders/[id]',
    widths: { ...at390('64:2453', 1143), 1280: { node: '66:4044', frame: 900 } },
  },
  'customer-order-preparing-vi': { route: '/orders/[id]', widths: at390('64:3880', 1125) },
  'customer-order-ready': { route: '/orders/[id]', widths: at390('64:2580', 1227) },
  'customer-order-ready-vi': { route: '/orders/[id]', widths: at390('64:4012', 1243) },
  'customer-order-completed': { route: '/orders/[id]', widths: at390('64:2707', 1357) },
  'customer-order-reconnecting': { route: '/orders/[id]', widths: at390('64:2859', 1143) },
  'customer-order-cancel-confirm': { route: '/orders/[id]', widths: at390('64:2995', 981) },
  'customer-order-cancelled': { route: '/orders/[id]', widths: at390('64:3115', 1069) },
  'customer-order-cancelled-points': { route: '/orders/[id]', widths: at390('115:1868', 1167) },
  'customer-order-expired': { route: '/orders/[id]', widths: at390('64:3238', 1069) },
  'customer-order-cancelled-by-staff': {
    route: '/orders/[id]',
    skip: STAFF_REFUND_AT_ONCE,
    widths: at390('64:3361', 1245),
  },
  'customer-order-cancelled-by-staff-points': {
    route: '/orders/[id]',
    skip: STAFF_REFUND_AT_ONCE,
    widths: at390('115:2025', 1277),
  },
  'customer-order-refunded': { route: '/orders/[id]', widths: at390('64:3497', 1201) },
  'customer-order-refund-failed': {
    route: '/orders/[id]',
    skip: 'a failed refund cannot be forced — the fake provider always refunds (handoff)',
    widths: at390('64:3634', 1245),
  },
  'customer-order-not-found': { route: '/orders/[id]', widths: at390('64:3770') },
  'customer-order-failed': { route: '/orders/[id]', skip: GATEWAY_DOWN, widths: at390('64:3823') },
  'customer-history-loading': { route: '/orders', skip: SERVER_FETCH, widths: at390('65:3324') },
  'customer-history-few': { route: '/orders', widths: { ...at390('65:3391', 770), 1280: null } },
  'customer-history-many': { route: '/orders', widths: at390('65:3509', 1104) },
  'customer-history-none': { route: '/orders', widths: { ...at390('65:3693'), 1280: null } },
  'customer-history-failed': { route: '/orders', skip: GATEWAY_DOWN, widths: at390('65:3751') },

  // Account and sign-in (D03, D06)
  'account-profile': { route: '/account', widths: { ...at390('65:3806', 1310), 1280: null } },
  'account-profile-vi': { route: '/account', widths: at390('65:4011', 1310) },
  'account-no-points': { route: '/account', widths: at390('65:3921', 950) },
  'account-points-spending': { route: '/account', widths: at390('115:2176', 1466) },
  'account-password-form': { route: '/account', widths: at390('116:2212') },
  'account-password-set-form': { route: '/account', widths: at390('116:2293') },
  'account-password-typing': { route: '/account', widths: at390('116:2365') },
  'account-password-submitting': { route: '/account', widths: at390('116:2447') },
  'account-password-current-wrong': { route: '/account', widths: at390('116:2529') },
  'account-password-too-short': { route: '/account', widths: at390('116:2617') },
  'account-password-too-long': { route: '/account', widths: at390('116:2700') },
  'account-password-changed': { route: '/account', widths: at390('116:2783') },
  'account-password-set': { route: '/account', widths: at390('116:2842') },
  'account-password-rate-limited': { route: '/account', widths: at390('116:2908') },
  'account-password-vi': { route: '/account', widths: at390('116:2993') },
  'account-sheet-staff': { route: '/', widths: at390('14:1942') },
  'account-sheet-admin': { route: '/', widths: at390('14:2033') },
  'account-sign-out-confirm': { route: '/', widths: at390('14:2130') },
  'account-menu-desktop': { route: '/', widths: { 1280: { node: '15:491', frame: 800 } } },
  'auth-login': { route: '/login', widths: { ...at390('13:3'), 1280: null } },
  'auth-login-vi': { route: '/login', widths: at390('13:112') },
  'auth-login-from-checkout': { route: '/login?next=/checkout', widths: at390('13:191', 895) },
  'auth-login-field-errors': { route: '/login', widths: at390('13:274', 855) },
  'auth-login-invalid-credentials': { route: '/login', widths: at390('13:366', 895) },
  'auth-login-locked-until': { route: '/login', widths: at390('13:451', 895) },
  'auth-login-locked': { route: '/login', widths: at390('13:531', 895) },
  'auth-login-deactivated': { route: '/login', widths: at390('13:611', 917) },
  'auth-login-rate-limited': { route: '/login', widths: at390('13:691', 895) },
  'auth-login-google-refused': { route: '/login', widths: at390('13:774', 895) },
  'auth-login-submitting': { route: '/login', widths: at390('13:854') },
  'auth-login-google-popup': {
    route: '/login',
    skip: 'the Google popup is a window of its own — the page behind it is auth-login (handoff: skip)',
    widths: at390('13:931'),
  },
  'auth-register': { route: '/register', widths: { ...at390('14:749', 915), 1280: null } },
  'auth-register-vi': { route: '/register', widths: at390('14:828', 915) },
  'auth-register-email-taken': { route: '/register', widths: at390('14:912', 989) },
  'auth-register-too-short': { route: '/register', widths: at390('14:998', 915) },
  'auth-register-too-long': { route: '/register', widths: at390('14:1082', 915) },
  'auth-register-rate-limited': { route: '/register', widths: at390('14:1166', 1007) },
  'auth-register-submitting': { route: '/register', widths: at390('14:1251', 915) },

  // PWA and errors (D01)
  'pwa-offline': { route: '/offline', widths: at390('16:2') },
  'pwa-offline-vi': { route: '/offline', widths: at390('16:48') },
  'pwa-install-android': {
    route: '(sheet)',
    skip: '`beforeinstallprompt` cannot be fired on demand (handoff: skip)',
    widths: at390('16:89'),
  },
  'pwa-install-ios': {
    route: '(sheet)',
    skip: 'iOS Safari only — the suite draws with Chromium (handoff: skip)',
    widths: at390('16:176'),
  },
  'error-not-found': { route: '/nope', widths: { ...at390('16:250'), 1280: null } },
  'error-server': {
    route: '(any)',
    skip: 'needs the gateway to answer 500 — not in the shared stack (handoff)',
    widths: at390('16:309'),
  },

  // Staff (D04) — the counter tablet, 1024 × 768; the board's rush also on a phone.
  'staff-board-rush': {
    route: '/staff',
    widths: { ...at1024('84:21'), 390: { node: '85:6950', frame: 844 } },
  },
  'staff-board-rush-vi': { route: '/staff', widths: at1024('85:5499') },
  'staff-board-new-order': { route: '/staff', widths: at1024('84:624') },
  'staff-board-undo': { route: '/staff', widths: at1024('84:1102') },
  'staff-board-moved-elsewhere': { route: '/staff', widths: at1024('84:1650') },
  'staff-board-loading': { route: '/staff', skip: SERVER_FETCH, widths: at1024('84:2467') },
  'staff-board-empty': { route: '/staff', widths: at1024('84:2597') },
  'staff-board-reconnecting': { route: '/staff', widths: at1024('84:2727') },
  'staff-board-failed': { route: '/staff', skip: GATEWAY_DOWN, widths: at1024('84:3265') },
  'staff-cancel': { route: '/staff', widths: at1024('85:2526') },
  'staff-cancel-typing': { route: '/staff', widths: at1024('85:3034') },
  'staff-cancel-typing-vi': { route: '/staff', widths: at1024('85:5972') },
  'staff-cancel-near-limit': { route: '/staff', widths: at1024('85:3541') },
  'staff-cancel-sending': { route: '/staff', widths: at1024('85:4052') },
  'staff-cancel-refused': { route: '/staff', widths: at1024('85:4565') },
  'staff-cancel-done': { route: '/staff', widths: at1024('85:5063') },
  'staff-stock': { route: '/staff/products', widths: { ...at1024('86:6328'), 390: null } },
  'staff-stock-vi': { route: '/staff/products', widths: at1024('86:8118') },
  'staff-stock-editing': { route: '/staff/products', widths: at1024('86:6648') },
  'staff-stock-saving': { route: '/staff/products', widths: at1024('86:6931') },
  'staff-stock-conflict': { route: '/staff/products', widths: at1024('86:7218') },
  'staff-stock-toggle-failed': { route: '/staff/products', widths: at1024('86:7512') },
  'staff-stock-toppings': { route: '/staff/products', widths: at1024('86:7813') },
  'staff-stock-loading': {
    route: '/staff/products',
    skip: SERVER_FETCH,
    widths: at1024('86:6222'),
  },
  'staff-stock-failed': {
    route: '/staff/products',
    skip: GATEWAY_DOWN,
    widths: at1024('86:8020'),
  },

  // Admin (D05) — the desktop console, 1280 only (no phone layout).
  'admin-categories': { route: '/admin/categories', widths: at1280('97:21') },
  'admin-categories-reordering': { route: '/admin/categories', widths: at1280('97:358') },
  'admin-categories-name-taken': { route: '/admin/categories', widths: at1280('97:691') },
  'admin-categories-delete-confirm': { route: '/admin/categories', widths: at1280('97:1066') },
  'admin-categories-in-use': { route: '/admin/categories', widths: at1280('97:1410') },
  'admin-categories-deleted': { route: '/admin/categories', widths: at1280('97:1752') },
  'admin-categories-loading': {
    route: '/admin/categories',
    skip: SERVER_FETCH,
    widths: at1280('97:1985'),
  },
  'admin-categories-empty': {
    route: '/admin/categories',
    skip: 'the seed always has categories — not reachable (handoff: skip)',
    widths: at1280('97:2154'),
  },
  'admin-categories-failed': {
    route: '/admin/categories',
    skip: GATEWAY_DOWN,
    widths: at1280('97:2323'),
  },
  'admin-products': { route: '/admin/products', widths: at1280('98:911') },
  'admin-products-filtered': { route: '/admin/products', widths: at1280('98:1293') },
  'admin-products-deleted': { route: '/admin/products', widths: at1280('98:1528') },
  'admin-toppings': { route: '/admin/toppings', widths: at1280('98:2144') },
  'admin-toppings-name-taken': { route: '/admin/toppings', widths: at1280('98:2437') },
  'admin-toppings-deleted': { route: '/admin/toppings', widths: at1280('98:2768') },
  'admin-product-editor': { route: '/admin/products/[id]', widths: at1280('100:1600', 2236) },
  'admin-product-editor-vi': { route: '/admin/products/[id]', widths: at1280('100:4483', 2236) },
  'admin-product-new': { route: '/admin/products/new', widths: at1280('100:1968', 2012) },
  'admin-product-editor-uploading': {
    route: '/admin/products/[id]',
    widths: at1280('100:2304', 2236),
  },
  'admin-product-editor-upload-refused': {
    route: '/admin/products/[id]',
    widths: at1280('100:2664', 2242),
  },
  'admin-product-editor-field-errors': {
    route: '/admin/products/[id]',
    widths: at1280('100:3024', 2354),
  },
  'admin-product-editor-name-taken': {
    route: '/admin/products/[id]',
    widths: at1280('185:6674', 2354),
  },
  'admin-product-editor-partial-failure': {
    route: '/admin/products/[id]',
    widths: at1280('100:3410', 2300),
  },
  'admin-product-editor-leave-prompt': {
    route: '/admin/products/[id]',
    widths: at1280('100:3770', 2236),
  },
  'admin-product-editor-deleted': {
    route: '/admin/products/[id]',
    widths: at1280('100:4131', 2306),
  },
  'admin-promotions': { route: '/admin/promotions', widths: at1280('102:3328') },
  'admin-promotions-create': { route: '/admin/promotions/new', widths: at1280('102:3633', 1072) },
  'admin-promotions-create-errors': {
    route: '/admin/promotions/new',
    widths: at1280('102:3858', 1166),
  },
  'admin-promotions-code-taken': {
    route: '/admin/promotions/new',
    widths: at1280('185:6453', 1166),
  },
  'admin-promotions-edit': { route: '/admin/promotions/[id]', widths: at1280('102:4106', 1070) },
  'admin-promotions-delete-confirm': {
    route: '/admin/promotions/[id]',
    widths: at1280('102:4357'),
  },
  'admin-promotions-empty': {
    route: '/admin/promotions',
    skip: 'the seed always has promotions — not reachable (handoff: skip)',
    widths: at1280('102:4592'),
  },
  'admin-users': { route: '/admin/users', widths: at1280('104:3764') },
  'admin-users-empty-search': { route: '/admin/users', widths: at1280('104:4078') },
  'admin-user-customer': { route: '/admin/users/[id]', widths: at1280('104:4245', 1445) },
  'admin-user-customer-vi': { route: '/admin/users/[id]', widths: at1280('104:6684', 1445) },
  'admin-user-staff': { route: '/admin/users/[id]', widths: at1280('104:4502', 937) },
  'admin-user-yourself': { route: '/admin/users/[id]', widths: at1280('104:4712', 937) },
  'admin-user-locked-until': { route: '/admin/users/[id]', widths: at1280('104:4923', 1501) },
  'admin-user-locked': { route: '/admin/users/[id]', widths: at1280('104:5180', 993) },
  'admin-user-deactivated': { route: '/admin/users/[id]', widths: at1280('104:5392', 1445) },
  'admin-user-role-confirm': { route: '/admin/users/[id]', widths: at1280('104:5646', 1445) },
  'admin-user-lock-dialog': { route: '/admin/users/[id]', widths: at1280('104:5922', 1445) },
  'admin-user-deactivate-confirm': { route: '/admin/users/[id]', widths: at1280('104:6202', 1445) },
  'admin-user-last-admin': { route: '/admin/users/[id]', widths: at1280('104:6468', 1007) },
  'admin-orders': { route: '/admin/orders', widths: at1280('105:5029', 844) },
  'admin-orders-filtered': { route: '/admin/orders', widths: at1280('105:5395') },
  'admin-orders-empty': { route: '/admin/orders', widths: at1280('105:5668') },
  'admin-order': { route: '/admin/orders/[id]', widths: at1280('105:5835', 1146) },
  'admin-order-vi': { route: '/admin/orders/[id]', widths: at1280('105:7061', 1146) },
  'admin-order-points': { route: '/admin/orders/[id]', widths: at1280('115:2295', 1146) },
  'admin-order-cancelled': { route: '/admin/orders/[id]', widths: at1280('105:6124', 1095) },
  'admin-order-refund-failed': {
    route: '/admin/orders/[id]',
    skip: 'a failed refund cannot be forced — the fake provider refunds at once (handoff: skip)',
    widths: at1280('105:6387', 1095),
  },
  'admin-order-degraded': {
    route: '/admin/orders/[id]',
    skip: 'needs identity or payment down — not in the shared stack (handoff: skip)',
    widths: at1280('105:6647', 1032),
  },
  'admin-order-not-found': { route: '/admin/orders/[id]', widths: at1280('105:6916') },
  'admin-sales': { route: '/admin', widths: at1280('106:6072', 1192) },
  'admin-sales-quiet': { route: '/admin', widths: at1280('106:6413', 1192) },
  'admin-sales-range-too-long': { route: '/admin', widths: at1280('106:6700') },
  'admin-sales-loading': { route: '/admin', skip: SERVER_FETCH, widths: at1280('106:6877', 972) },
  'admin-sales-failed': { route: '/admin', skip: GATEWAY_DOWN, widths: at1280('106:7145') },
};

export const isSkipped = (state: State): state is SkippedState => 'skip' in state;
