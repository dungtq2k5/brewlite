'use client';

import { CircleAlert, Eye, EyeOff } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

interface Props {
  name: string;
  label: string;
  type?: 'text' | 'email' | 'password';
  placeholder?: string;
  help?: string;
  error?: string;
  /** A way out under the error (a link); the message is then announced as an alert. */
  action?: ReactNode;
  defaultValue?: string;
  autoComplete?: string;
  required?: boolean;
  onChange?: (event: React.ChangeEvent<HTMLInputElement>) => void;
}

/**
 * The frames' Form Field: label, 6 px, the input, 6 px, help or error below (announced politely);
 * an error rings the input 2 px and leads with an icon. A password gets a 44 px show/hide.
 */
export function FormField({
  name,
  label,
  type = 'text',
  help,
  error,
  action,
  ...rest
}: Readonly<Props>) {
  const { t } = useTranslation('common');
  const id = useId();
  const messageId = `${id}-message`;
  const [shown, setShown] = useState(false);
  const message = error ?? help;
  const isPassword = type === 'password';

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={name}
          type={isPassword && shown ? 'text' : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={message ? messageId : undefined}
          className={`input border-base-content/50 w-full text-base ${isPassword ? 'pr-12' : ''} ${error ? 'input-error border-2' : ''}`}
          {...rest}
        />
        {isPassword && (
          <button
            type="button"
            aria-label={shown ? t('form.hidePassword') : t('form.showPassword')}
            aria-pressed={shown}
            onClick={() => setShown((s) => !s)}
            className="absolute top-0 right-0 grid h-full min-w-11 place-items-center"
          >
            {shown ? <EyeOff aria-hidden size={20} /> : <Eye aria-hidden size={20} />}
          </button>
        )}
      </div>
      {/* Empty, it takes back the gap above it, so a bare field is label + input (70 px). */}
      <p
        id={messageId}
        role={action ? 'alert' : undefined}
        aria-live={action ? undefined : 'polite'}
        className={`text-sm empty:-mt-1.5 ${error ? 'text-error font-medium' : 'text-base-content/72'}`}
      >
        {error ? (
          <span className="flex items-start gap-1.5">
            <CircleAlert aria-hidden size={16} className="mt-0.5 shrink-0" />
            {error}
          </span>
        ) : (
          help
        )}
        {action && <span className="mt-4 flex min-h-8 items-center">{action}</span>}
      </p>
    </div>
  );
}
