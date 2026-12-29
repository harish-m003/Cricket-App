import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MenuButton } from '@/components/shell/menu-button';
import { useLayout } from '@/hooks/use-layout';
import { useTheme } from '@/lib/theme';

import { IconButton } from './button';
import { ChevronLeft } from './icons';
import { T } from './text';

interface ScreenProps {
  title: string;
  /** Main pages show the sidebar button; everything else shows a back button. */
  main?: boolean;
  right?: ReactNode;
  children: ReactNode;
  /** Stays above the keyboard and the home indicator. */
  footer?: ReactNode;
  /** Rendered between the header and the scrolling area. */
  top?: ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  maxWidth?: number;
}

export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export function Screen({ title, main, right, children, footer, top, scroll = true, refreshing = false, onRefresh, maxWidth = 960 }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const { gutter } = useLayout();
  const { c } = useTheme();
  const centre = { width: '100%', maxWidth, alignSelf: 'center' } as const;
  return (
    <View className="flex-1 bg-bg" style={{ paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}>
      <View className="min-h-[56px] flex-row items-center gap-1 px-1">
        {main ? <MenuButton /> : <IconButton icon={ChevronLeft} label="Back" onPress={goBack} />}
        <T variant="title" className="min-w-0 flex-1" numberOfLines={1}>{title}</T>
        {right}
      </View>
      {top}
      <KeyboardAvoidingView behavior="padding" className="flex-1" keyboardVerticalOffset={0}>
        {scroll ? (
          <ScrollView
            className="flex-1"
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: 12, paddingBottom: footer ? 24 : insets.bottom + 32 }}
            refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.pitch} colors={[c.pitch]} /> : undefined}
          >
            <View style={centre} className="gap-6">{children}</View>
          </ScrollView>
        ) : (
          <View className="flex-1">{children}</View>
        )}
        {footer ? (
          <View className="border-t border-line bg-bg pt-3" style={{ paddingHorizontal: gutter, paddingBottom: insets.bottom + 12 }}>
            <View style={centre} className="gap-2">{footer}</View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}
