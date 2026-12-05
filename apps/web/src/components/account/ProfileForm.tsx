'use client';

import { Lock } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useTranslation } from 'react-i18next';
import { FULL_NAME_MAX_LENGTH } from '@brewlite/contracts';
import { updateProfile } from '@/actions/account';
import { Alert } from '../Alert';
import { LanguageSwitch } from '../LanguageSwitch';
import { useToast } from '../Toast';

/** Name (editable), email (locked), language (the header's switch, which saves to the account). */
export function ProfileForm({ fullName, email }: Readonly<{ fullName: string; email: string }>) {
  const { t } = useTranslation('account');
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState(fullName);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const dirty = name.trim() !== fullName && name.trim() !== '';

  const save = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    startTransition(async () => {
      setFailed(false);
      const result = await updateProfile(name);
      if (!result.ok) return setFailed(true);
      router.refresh();
      toast({ message: t('profile.saved') });
    });
  };

  return (
    <section aria-labelledby="profile-title" className="flex flex-col gap-2.5 pt-2">
      <h2 id="profile-title" className="text-lg font-semibold">
        {t('profile.heading')}
      </h2>
      {/* Frame `65:3806`: name, the locked email, language, then *Save* — the switch saves on its
          own, so it sits inside the form only to keep the frame's order (its buttons are type=button). */}
      <form onSubmit={save} className="flex flex-col gap-2.5">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">{t('profile.name')}</span>
          <input
            className="input border-base-content/50 w-full text-base"
            value={name}
            maxLength={FULL_NAME_MAX_LENGTH}
            autoComplete="name"
            onChange={(e) => setName(e.target.value)}
          />
          <span className="text-base-content/72 text-sm">{t('profile.nameHelp')}</span>
        </label>
        <div className="flex items-center gap-2">
          <label className="flex min-w-0 flex-1 flex-col">
            <span className="text-sm font-semibold">{t('profile.email')}</span>
            {/* Read-only, drawn as text; still a textbox so it keeps its name and the note. */}
            <input
              className="text-base-content/75 w-full bg-transparent text-base"
              value={email}
              readOnly
              data-variable
              aria-describedby="email-note"
            />
          </label>
          <Lock aria-hidden size={16} className="shrink-0" />
          <span id="email-note" className="sr-only">
            {t('profile.emailLocked')}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold">{t('profile.language')}</p>
            <p className="text-base-content/72 text-[13px] leading-[18px]">
              {t('profile.languageSaved')}
            </p>
          </div>
          <LanguageSwitch />
        </div>
        {failed && <Alert type="error">{t('profile.failed')}</Alert>}
        <button type="submit" className="btn btn-secondary" disabled={!dirty || pending}>
          {t('profile.save')}
        </button>
      </form>
    </section>
  );
}
