import { type ReactNode, useEffect } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/lib/theme';
import { noteSheetClosed, useUi } from '@/store/ui';

import { Button, IconButton } from './button';
import { X } from './icons';
import { T } from './text';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Set false when the content does its own scrolling. */
  scroll?: boolean;
}

/** Slides up from the bottom on phones; a centred panel on tablets. Never taller than the screen. */
export function Sheet({ open, onClose, title, children, footer, scroll = true }: SheetProps) {
  const insets = useSafeAreaInsets();
  const { height, tablet, landscapePhone } = useLayout();
  const { c } = useTheme();
  useEffect(() => {
    if (open) return noteSheetClosed;
  }, [open]);
  const centred = tablet && !landscapePhone;
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent supportedOrientations={['portrait', 'landscape']}>
      <KeyboardAvoidingView behavior="padding" className={`flex-1 ${centred ? 'items-center justify-center p-6' : 'justify-end'}`}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} className="absolute inset-0 bg-black/50" />
        <Animated.View
          entering={centred ? FadeIn : SlideInDown.duration(240)}
          accessibilityViewIsModal
          style={{
            backgroundColor: c.bg, width: '100%', maxWidth: centred ? 560 : undefined, maxHeight: height - insets.top - 24,
            borderTopLeftRadius: 24, borderTopRightRadius: 24, borderBottomLeftRadius: centred ? 24 : 0, borderBottomRightRadius: centred ? 24 : 0,
            paddingBottom: centred ? 16 : insets.bottom + 16, paddingLeft: centred ? 0 : insets.left, paddingRight: centred ? 0 : insets.right,
          }}
        >
          <View className="flex-row items-center justify-between py-2 pl-5 pr-2">
            <T variant="title" className="shrink" numberOfLines={2}>{title}</T>
            <IconButton icon={X} label="Close" onPress={onClose} />
          </View>
          {scroll ? (
            <ScrollView keyboardShouldPersistTaps="handled" className="shrink grow-0" contentContainerClassName="gap-4 px-5 pb-4">{children}</ScrollView>
          ) : (
            <View className="shrink px-5 pb-2">{children}</View>
          )}
          {footer ? <View className="gap-2 border-t border-line px-5 pt-3">{footer}</View> : null}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Rendered once at the root; opened with confirm() from store/ui. */
export function ConfirmHost() {
  const dialog = useUi((s) => s.dialog);
  return (
    <Modal visible={!!dialog} transparent animationType="fade" onRequestClose={() => dialog?.resolve(false)} statusBarTranslucent navigationBarTranslucent supportedOrientations={['portrait', 'landscape']}>
      <View className="flex-1 items-center justify-center bg-black/50 p-6">
        {dialog ? (
          <View accessibilityViewIsModal accessibilityRole="alert" className="w-full max-w-[420px] gap-3 rounded-2xl bg-bg p-5">
            <T variant="title">{dialog.title}</T>
            {dialog.message ? <T tone="muted">{dialog.message}</T> : null}
            <View className="mt-2 flex-row flex-wrap gap-2">
              <Button kind="secondary" label={dialog.cancel ?? 'Cancel'} onPress={() => dialog.resolve(false)} className="min-w-[110px] flex-1" />
              <Button kind={dialog.danger ? 'danger' : 'primary'} label={dialog.confirm} onPress={() => dialog.resolve(true)} className="min-w-[110px] flex-1" />
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}
