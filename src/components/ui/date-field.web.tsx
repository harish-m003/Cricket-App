import { createElement } from 'react';

import { parseDay, toDay } from '@/lib/dates';
import { useTheme } from '@/lib/theme';

import type { DateFieldProps } from './date-field';
import { FieldShell } from './fields';

const pad = (n: number) => String(n).padStart(2, '0');

export function DateField({ label, mode, value, onChange, min, error }: DateFieldProps) {
  const { c, dark } = useTheme();
  const text = mode === 'date' ? toDay(value) : `${pad(value.getHours())}:${pad(value.getMinutes())}`;
  return (
    <FieldShell label={label} error={error}>
      {createElement('input', {
        type: mode,
        value: text,
        min: mode === 'date' && min ? toDay(min) : undefined,
        'aria-label': label,
        onChange: (e: { target: { value: string } }) => {
          if (!e.target.value) return;
          const next = new Date(value);
          if (mode === 'date') {
            const d = parseDay(e.target.value);
            next.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
          } else {
            const [h, m] = e.target.value.split(':').map(Number);
            next.setHours(h, m, 0, 0);
          }
          onChange(next);
        },
        style: {
          boxSizing: 'border-box', width: '100%', minHeight: 52, borderRadius: 12, border: `1px solid ${error ? c.ball : c.line}`, padding: '0 16px',
          background: c.surface, color: c.ink, font: '400 15px Poppins_400Regular', colorScheme: dark ? 'dark' : 'light',
        },
      })}
    </FieldShell>
  );
}
