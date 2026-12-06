# Flow — signing in, staying signed in, signing out

**How a visitor becomes a customer, staff member or admin, and stops being one.** Two ways in (a password, or Google through Firebase), one session (BrewLite's own tokens in two cookies), and one place that keeps it alive (the web server's proxy).

[ADR 0013](../../decisions/0013-identity-issues-brewlite-tokens-and-firebase-only-proves-sign-ins.md) · [ADR 0014](../../decisions/0014-the-web-server-is-the-gateways-only-client.md) · [ADR 0016](../../decisions/0016-three-fixed-roles-and-a-compile-time-permission-catalogue.md) · [ADR 0029](../../decisions/0029-guests-browse-and-build-a-cart-and-sign-in-only-to-order.md)

---

## 1. Two ways in, one session

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant W as Web server (Server Action)
  participant G as Gateway
  participant I as identity
  participant F as Firebase (emulator locally)
  alt email and password
    B->>W: signIn / signUp (form)
    W->>G: POST /auth/login or /auth/register
    G->>I: gRPC (AuthService)
  else Continue with Google
    B->>F: Firebase JS SDK popup
    F-->>B: Firebase ID token
    B->>W: signInWithFirebase(idToken)
    W->>G: POST /auth/firebase
    G->>I: gRPC
    I->>I: verify with firebase-admin, find or link by email
  end
  I->>I: completeSignIn: lift an expired lock, refuse locked / deactivated, create the session
  I-->>G: access token (ES256 JWT) + refresh token
  G-->>W: tokens
  W->>W: setSession: httpOnly cookies bl_at, bl_rt
  W-->>B: redirect to ?next (relative paths only)
```

- **Firebase only proves who signed in.** identity checks the ID token (`FirebaseAuthProvider.verify`), then issues BrewLite's own tokens. Only `google.com` and `apple.com` are accepted as providers. The page signs out of Firebase straight away, so Firebase keeps no session for BrewLite.
- **An unverified Google email is refused**: `FIREBASE_TOKEN_INVALID` with reason `EMAIL_UNVERIFIED`.
- **A Google sign-in finds the account by Firebase id, then by email** (`AuthService.signInWithFirebase`). An existing password account with the same email gets Google linked to it, so a customer never ends up with two accounts. **Linking clears the password and signs out every device**, in one transaction. "Verified" is Google's side only: BrewLite never verifies a password account's email. A deactivated account found by email is refused, and no second account is made. Two first sign-ins racing: the loser hits the unique constraint and retries once.
- **Both ways in end in `completeSignIn`**: lift a lock whose end date has passed, refuse `ACCOUNT_LOCKED` (with its end date) or `ACCOUNT_DEACTIVATED`, stamp the last sign-in, create the session and sign the access token.
- **Browser JavaScript never sees a token.** Both cookies are `httpOnly` and `SameSite=Lax`. The generated API client runs only on the web server.
- **Passwords** are bcrypt; their length is checked in **bytes** (`PASSWORD_MAX_BYTES`), since bcrypt reads at most 72. An unknown email still runs one compare against a dummy hash, so the response time does not reveal which emails exist. The password is checked **before** the lock: a wrong password on a locked account is `INVALID_CREDENTIALS`, never `ACCOUNT_LOCKED`.

## 2. Staying signed in

The access token lives for 15 minutes; the refresh token for 30 days. **`proxy.ts` refreshes** on any request where `bl_rt` exists and `bl_at` is missing, expired, or within `REFRESH_WITHIN_SECONDS` of expiring. It calls `POST /auth/refresh` (`refreshAccessToken`), sets a fresh `bl_at`, and rewrites the forwarded `cookie` header so the same render is already signed in. `bl_rt` is not rotated, so it isn't set again.

- A Server Component **cannot set cookies**, so a refresh during a page render would silently do nothing. That is why the proxy does it, before any page renders.
- A refresh answered **`401`** (session gone, account locked or deactivated) clears both cookies. The visitor is a guest again.
- **Any other refresh failure** (gateway down or erroring) leaves the cookies as they are, with no access token. A guarded page then redirects to `/login` with `bl_rt` still set, and the next request tries again.
- The refresh token is stored only as a SHA-256 hash in `sessions`, and is **not rotated** ([ADR 0014](../../decisions/0014-the-web-server-is-the-gateways-only-client.md) says why).

## 3. Guests, and where sign-in is asked for

A guest browses the menu and builds a cart freely. The proxy sends a guest who asks for `/checkout`, `/orders*` or `/account` to `/login?next=<path>`. After sign-in, the Server Action redirects to `next` **only if it is a relative path**: one leading `/`, never `//`. Otherwise the link could bounce someone to another site.

A guest, or a role without access, who asks for `/staff*` or `/admin*` is sent to `/`, not to `/login` (`roleRedirect`).

The proxy is the fast path, not the guard. The `admin` and `staff` layouts check again on the server, and `/account` checks in its page. `/checkout` and `/orders` rely on the gateway refusing a request with no session. **The gateway's permission check is the real authorization**: `AuthGuard → PermissionGuard → RateLimitGuard`, applied globally. Routes declare a permission, never a role.

## 4. Signing out, and being signed out

- **Sign-out** (`SignOutButton`, a Client Component): with items in the cart it asks first, then **clears the cart**, then calls the sign-out Server Action. The order matters because a Server Action cannot reach `localStorage`. The server deletes the session for this refresh token (best effort) and both cookies go. The next person on a shared device does not inherit the cart. Signing **in** never clears it.
- **A role change, a lock or a deactivation** deletes all of that user's sessions, in the same transaction. **A password change** deletes the user's *other* sessions. An access token already issued stays valid until it expires, **at most 15 minutes**. That window is stated and accepted.
- **A lock with an end date** lifts itself at the next sign-in after that date (`liftExpiredLock`). Refresh runs the same check, but a lock deletes every session, so in practice no refresh token survives to use it.

---

## 5. Edge cases

| Situation | What happens | Why |
| :---- | :---- | :---- |
| Google email not verified | refused, with its own message | linking by email is only safe for a verified email |
| Password account, then Google with the same email | Google is linked to the existing account | one person, one account |
| `next=//evil.example` | ignored; redirect to the default page | open-redirect protection |
| Locked account signs in | refused, with the lock's end date if it has one, but only after a correct password | the lock's reason is for admins only; a wrong password reveals nothing |
| Google linked to a password account | the password is cleared and every device signed out | one way in per account; old sessions belonged to the password |
| Admin demotes themselves, or the last active admin | refused | the shop must keep an admin |
| The emulator variable set in production | identity refuses to boot | `firebase-admin` accepts unsigned tokens when it is set |

## 6. When it misbehaves — where to look first

| Symptom | Look at |
| :---- | :---- |
| Signed-in users keep landing on `/login` | `proxy.ts` and `refreshAccessToken`: the refresh failing for a reason other than `401` (gateway down) keeps the cookies but signs nobody in |
| A sign-in "works" but the next page is a guest's | `cookieSecure()`: under `NODE_ENV=production` the cookies are `Secure`, and a browser drops them over plain http |
| Google sign-in fails only locally | the Firebase emulator is up, and the web's `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL` matches identity's `FIREBASE_AUTH_EMULATOR_HOST` |
| A locked user still acts for a few minutes | expected: the access token lives up to 15 minutes |
| Too many attempts | the gateway's `RateLimitGuard` (Redis), keys `gw:rl:<class>:<kind>:<value>`, limits in `RATE_LIMITS`. `AUTH` counts per address and per email on register, login and Firebase (address only for Firebase, which sends no email); `SESSION` counts per address on refresh and logout. A Redis error lets the request through, with one error log. |
