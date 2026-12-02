'use client';

import { TextField, type TextFieldProps } from '@globetrot/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import styles from '../auth.module.css';

/** A password input the person can read while typing: hidden until they press "Show password". */
export function PasswordInput(props: Omit<TextFieldProps, 'type' | 'name' | 'action'>) {
  const t = useTranslations('auth');
  const [shown, setShown] = useState(false);
  return (
    <TextField
      {...props}
      type={shown ? 'text' : 'password'}
      name="password"
      // Shown as text, it must not be corrected, capitalised or sent to a spelling service.
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck="false"
      action={
        <button type="button" className={styles.reveal} onClick={() => setShown(!shown)}>
          {shown ? t('hidePassword') : t('showPassword')}
        </button>
      }
    />
  );
}
