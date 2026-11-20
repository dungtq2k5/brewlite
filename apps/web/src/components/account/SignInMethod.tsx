'use client';

import { LoaderCircle, Lock } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { changePassword } from '@/actions/account';
import { errorMessage } from '@/i18n/error-message';
import type { Locale } from '@/i18n/settings';
import { validateNewPassword } from '@/lib/validate-auth';
import { FormField } from '../FormField';
import { Notice } from '../Notice';
import { GoogleMark } from '../GoogleMark';

type Done = 'changed' | 'setDone' | null;

/**
 * *Sign-in* (`116:2207`): how this account signs in and one button — *Change password*, or *Set a
 * password* for a Google-only account. The form opens in place; *Cancel* closes it; success collapses
 * it with a line, and a refresh flips `hasPassword` so the list and the button follow. Both methods
 * are listed when both apply — a Google account that set a password signs in either way.
 */
export function SignInMethod({
  hasPassword,
  signsInWithGoogle,
}: Readonly<{ hasPassword: boolean; signsInWithGoogle: boolean }>) {
  const { t, i18n } = useTranslation(['account', 'auth', 'errors']);
  const locale = i18n.language as Locale;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<Done>(null);
  const [pending, setPending] = useState(false);
  const [filled, setFilled] = useState({ current: false, next: false });
  const [errors, setErrors] = useState<{
    current?: string;
    next?: string;
    form?: { code: string; message: string };
  }>({});
  const [formKey, setFormKey] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  // Whether this account had a password when the form opened — the success line depends on it.
  const hadPassword = useRef(hasPassword);

  const ready = filled.next && (!hasPassword || filled.current);

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const currentPassword = hasPassword ? String(data.get('currentPassword') ?? '') : undefined;
    const newPassword = String(data.get('newPassword') ?? '');
    const found: typeof errors = {};
    if (hasPassword && currentPassword === '') found.current = t('signIn.currentEmpty');
    const rule = validateNewPassword(newPassword);
    if (rule) found.next = t(`auth:validation.${rule}`);
    setErrors(found);
    if (found.current || found.next) return;

    setPending(true);
    const result = await changePassword({ currentPassword, newPassword });
    setPending(false);
    if (result.ok) {
      setDone(hadPassword.current ? 'changed' : 'setDone');
      setOpen(false);
      setFormKey((k) => k + 1);
      router.refresh(); // `hasPassword` flips for a Google-only account
      return;
    }
    if (result.code === 'CURRENT_PASSWORD_INCORRECT') {
      // The new password stays typed — only the current one was wrong.
      setErrors({ current: t('signIn.incorrect') });
      return;
    }
    setErrors({
      form: { code: result.code, message: errorMessage(t, locale, result.code, result.details) },
    });
  };

  const close = () => {
    setOpen(false);
    setErrors({});
    setFilled({ current: false, next: false });
    setFormKey((k) => k + 1);
  };

  return (
    <section aria-labelledby="signin-title" className="flex flex-col gap-3 pt-2">
      <h2 id="signin-title" className="text-lg font-semibold">
        {t('signIn.heading')}
      </h2>
      <ul className="flex flex-col gap-2 text-[15px] leading-[22px]">
        {signsInWithGoogle && (
          <li className="flex items-center gap-2.5">
            <GoogleMark />
            {t('signIn.google')}
          </li>
        )}
        {hasPassword && (
          <li className="flex items-center gap-2.5">
            <Lock aria-hidden size={20} className="shrink-0" />
            {t('signIn.password')}
          </li>
        )}
      </ul>
      {/* The frames' filled Alert sits between the methods and the form or button. */}
      {done && (
        <div role="status">
          <Notice type="success">{t(`signIn.${done}`)}</Notice>
        </div>
      )}
      {errors.form && (
        <div role="alert">
          <Notice type={errors.form.code === 'RATE_LIMITED' ? 'warning' : 'error'}>
            {errors.form.message}
          </Notice>
        </div>
      )}

      {!open ? (
        <button
          type="button"
          className="btn btn-secondary w-full"
          onClick={() => {
            hadPassword.current = hasPassword;
            setDone(null);
            setOpen(true);
          }}
        >
          {hasPassword ? t('signIn.change') : t('signIn.set')}
        </button>
      ) : (
        <form
          key={formKey}
          ref={form}
          noValidate
          onSubmit={(e) => void submit(e)}
          className="bg-base-200 flex flex-col gap-3.5 rounded-2xl p-4"
        >
          <h3 className="font-bold">{hasPassword ? t('signIn.change') : t('signIn.set')}</h3>
          {hasPassword && (
            <FormField
              name="currentPassword"
              type="password"
              label={t('signIn.current')}
              autoComplete="current-password"
              error={errors.current}
              onChange={(e) => setFilled((f) => ({ ...f, current: e.target.value !== '' }))}
            />
          )}
          <FormField
            name="newPassword"
            type="password"
            label={t('signIn.new')}
            placeholder={t('auth:passwordPlaceholder')}
            autoComplete="new-password"
            help={t('signIn.newHelp')}
            error={errors.next}
            onChange={(e) => setFilled((f) => ({ ...f, next: e.target.value !== '' }))}
          />
          {!hasPassword && (
            <p className="text-base-content/72 text-[13px] leading-[18px]">{t('signIn.setHint')}</p>
          )}
          {/* Right-aligned, *Cancel* first — in the DOM too, so focus follows what is seen. */}
          <div className="flex justify-end gap-2.5">
            <button type="button" className="btn btn-ghost" onClick={close}>
              {t('signIn.cancel')}
            </button>
            <button
              type="submit"
              className={`btn btn-primary ${pending ? 'disabled:bg-primary disabled:text-primary-content' : 'disabled:bg-base-300 disabled:text-base-content/50'}`}
              disabled={!ready || pending}
            >
              {pending && <LoaderCircle aria-hidden size={20} className="animate-spin" />}
              {pending
                ? t('signIn.saving')
                : hasPassword
                  ? t('signIn.update')
                  : t('signIn.setSubmit')}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
