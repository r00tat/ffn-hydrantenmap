'use client';

import TextField, { type TextFieldProps } from '@mui/material/TextField';
import { useState } from 'react';

export type AutosaveFieldProps = Omit<
  TextFieldProps,
  'value' | 'onChange' | 'onBlur' | 'onFocus' | 'error'
> & {
  value: string;
  isValid?: (text: string) => boolean;
  /** Called on leaving the field, only with a valid and changed text. */
  onSave: (text: string) => void;
};

/**
 * Text field that saves on leaving it. While it has the focus it keeps its own
 * text, otherwise it follows `value` — which others may change at any time.
 */
export default function AutosaveField({
  value,
  isValid = () => true,
  onSave,
  ...props
}: AutosaveFieldProps) {
  const [text, setText] = useState<string>();
  const shown = text ?? value;
  const invalid = !isValid(shown);
  return (
    <TextField
      {...props}
      value={shown}
      error={invalid}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        // An invalid text stays visible, so that it can be corrected.
        if (invalid) return;
        if (text !== undefined && text.trim() !== value) onSave(text.trim());
        setText(undefined);
      }}
    />
  );
}
