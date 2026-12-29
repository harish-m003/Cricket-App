import { Text, type TextProps } from 'react-native';

const VARIANT = {
  // Poppins is a wide face, so sizes run a little smaller than Tailwind's defaults.
  hero: 'font-score text-[40px] leading-[50px]',
  display: 'font-score text-[30px] leading-[40px]',
  title: 'font-display text-[20px] leading-[28px]',
  heading: 'font-display text-[17px] leading-[24px]',
  body: 'font-sans text-[15px] leading-[23px]',
  strong: 'font-semi text-[15px] leading-[22px]',
  label: 'font-medium text-[13px] leading-[19px]',
  small: 'font-sans text-[13px] leading-[20px]',
  caption: 'font-medium text-[12px] leading-[17px]',
} as const;

const TONE = {
  ink: 'text-ink', muted: 'text-muted', pitch: 'text-pitch', onPitch: 'text-on-pitch', ball: 'text-ball', gold: 'text-gold',
  sky: 'text-sky', cream: 'text-cream', accent: 'text-accent', field: 'text-field', creamMuted: 'text-cream/75',
} as const;

export type TextTone = keyof typeof TONE;

interface Props extends TextProps {
  variant?: keyof typeof VARIANT;
  tone?: TextTone;
  className?: string;
}

/** All text goes through here. It follows the system font size, capped so layouts hold together. */
export function T({ variant = 'body', tone = 'ink', className = '', ...props }: Props) {
  const large = variant === 'hero' || variant === 'display' || variant === 'title';
  return (
    <Text
      maxFontSizeMultiplier={large ? 1.3 : 1.7}
      accessibilityRole={variant === 'title' || variant === 'heading' ? 'header' : undefined}
      {...props}
      className={`${VARIANT[variant]} ${TONE[tone]} ${className}`}
    />
  );
}
