'use client';

import { LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { useActionState } from 'react';
import { useTranslation } from 'react-i18next';
import { signIn, signUp, type AuthFormState } from '@/actions/auth';
import { FormField } from './FormField';
import { Notice } from './Notice';
import { SocialButtons } from './SocialButtons';
import { useErrorMessage } from './useErrorMessage';

const initial: AuthFormState = {};

/** `/login` and `/register` share everything but the extra name field, the copy and the action. */
export function AuthForm({ mode, next }: Readonly<{ mode: 'login' | 'register'; next: string }>) {
  const { t } = useTranslation('auth');
  const message = useErrorMessage();
  const [state, action, pending] = useActionState(mode === 'login' ? signIn : signUp, initial);
  const register = mode === 'register';
  const field = (key: keyof NonNullable<AuthFormState['fieldErrors']>) => {
    const k = state.fieldErrors?.[key];
    return k ? t(`validation.${k}`) : undefined;
  };
  const otherPage = `${register ? '/login' : '/register'}${next === '/' ? '' : `?next=${encodeURIComponent(next)}`}`;
  const fromCheckout = !register && next.startsWith('/checkout');
  // A taken email is the email field's error, with the way to sign in under it (frame 14:912).
  const emailTaken = state.code === 'EMAIL_TAKEN';
  const refusal = state.code && !emailTaken ? message(state.code, state.details) : undefined;

  return (
    <div className="flex flex-col gap-5">
      {fromCheckout && (
        <div role="status">
          <Notice type="info">{t('login.fromCheckout')}</Notice>
        </div>
      )}
      {refusal && (
        <div role="alert">
          <Notice type={state.code === 'RATE_LIMITED' ? 'warning' : 'error'}>{refusal}</Notice>
        </div>
      )}
      <SocialButtons next={next} />
      <div className="text-base-content/72 flex items-center gap-3 text-sm" role="separator">
        <span className="bg-base-300 h-px flex-1" />
        {t('or')}
        <span className="bg-base-300 h-px flex-1" />
      </div>
      <form action={action} noValidate className="flex flex-col gap-4">
        <input type="hidden" name="next" value={next} />
        {register && (
          <FormField
            name="fullName"
            label={t('register.fullName')}
            placeholder={t('register.fullNamePlaceholder')}
            autoComplete="name"
            defaultValue={state.values?.fullName}
            error={field('fullName')}
          />
        )}
        <FormField
          name="email"
          type="email"
          label={t('email')}
          placeholder={t('emailPlaceholder')}
          autoComplete="email"
          defaultValue={state.values?.email}
          error={emailTaken ? message(state.code!, state.details) : field('email')}
          action={
            emailTaken && (
              <Link href={otherPage} className="link text-primary font-semibold">
                {t('emailTakenAction')} →
              </Link>
            )
          }
        />
        <FormField
          name="password"
          type="password"
          label={t('password')}
          placeholder={t('passwordPlaceholder')}
          autoComplete={register ? 'new-password' : 'current-password'}
          help={register ? t('register.passwordHelp') : undefined}
          error={field('password')}
        />
        {/* Submitting keeps the brown button, with a spinner (frames 13:854, 14:1251). */}
        <button
          type="submit"
          className="btn btn-primary disabled:bg-primary disabled:text-primary-content w-full"
          disabled={pending}
        >
          {pending && <LoaderCircle aria-hidden size={20} className="animate-spin" />}
          {t(`${mode}.${pending ? 'submitting' : 'submit'}`)}
        </button>
      </form>
      <p className="flex min-h-11 flex-wrap items-center justify-center gap-x-1.5 text-[15px] leading-[23px]">
        <span className="text-base-content/75">
          {t(register ? 'register.haveAccount' : 'login.newHere')}
        </span>{' '}
        <Link href={otherPage} className="link text-primary font-semibold">
          {t(register ? 'register.signIn' : 'login.createAccount')}
        </Link>
      </p>
    </div>
  );
}
