'use client';

import { LoaderCircle } from 'lucide-react';
import { FirebaseError } from 'firebase/app';
import { GoogleAuthProvider, OAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { signInWithFirebase } from '@/actions/auth';
import { parsePublicEnv } from '@/config/env.schema';
import { firebaseAuth } from '@/lib/firebase';
import { useErrorMessage } from './useErrorMessage';
import { Notice } from './Notice';
import { GoogleMark } from './GoogleMark';

const QUIET = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request']);

/** The frames' Social Button: 46 px, a half-ink 1-px border, the mark 10 px from the words. */
const SOCIAL = 'btn btn-outline border-base-content/50 h-11.5 w-full gap-2.5';

const noop = () => () => {};
/** An installed iOS web app cannot open the Google popup reliably (ADR 0032's stated risk). */
const iosStandalone = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) &&
  (window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as { standalone?: boolean }).standalone === true);

export function SocialButtons({ next }: Readonly<{ next: string }>) {
  const { t } = useTranslation('auth');
  const [busy, setBusy] = useState<'google' | 'apple' | null>(null);
  const [failure, setFailure] = useState<{ code: string; details?: unknown } | null>(null);
  const standalone = useSyncExternalStore(noop, iosStandalone, () => false);
  const apple = parsePublicEnv().NEXT_PUBLIC_APPLE_SIGN_IN_ENABLED;
  const message = useErrorMessage();

  const run = async (kind: 'google' | 'apple') => {
    setBusy(kind);
    setFailure(null);
    try {
      const auth = firebaseAuth();
      const provider =
        kind === 'google' ? new GoogleAuthProvider() : new OAuthProvider('apple.com');
      const { user } = await signInWithPopup(auth, provider);
      const idToken = await user.getIdToken();
      await signOut(auth); // Firebase keeps no session for BrewLite (architecture §4.4).
      const result = await signInWithFirebase(idToken, next);
      // A success redirects; only a failure comes back here.
      setFailure(result);
    } catch (error) {
      if (!(error instanceof FirebaseError && QUIET.has(error.code))) {
        setFailure({ code: 'FIREBASE_TOKEN_INVALID', details: { reason: 'INVALID' } });
      }
    } finally {
      setBusy(null);
    }
  };

  // A refusal sits above the button, in the page's 20-px rhythm (frame 13:774); the button and
  // its notice are 10 px apart.
  return (
    <>
      {failure && (
        <div role="alert">
          <Notice type="error">{message(failure.code, failure.details)}</Notice>
        </div>
      )}
      <div className="flex flex-col gap-2.5">
        {standalone ? (
          <p className="text-sm">{t('iosStandalone')}</p>
        ) : (
          <>
            <button
              type="button"
              className={SOCIAL}
              disabled={busy !== null}
              onClick={() => run('google')}
            >
              {busy === 'google' && <LoaderCircle aria-hidden size={20} className="animate-spin" />}
              <GoogleMark />
              {t('google')}
            </button>
            <p className="text-base-content/72 text-[13px] leading-[18px]">{t('linkingNotice')}</p>
          </>
        )}
        {apple && (
          <button
            type="button"
            className={SOCIAL}
            disabled={busy !== null}
            onClick={() => run('apple')}
          >
            {t('apple')}
          </button>
        )}
      </div>
    </>
  );
}
