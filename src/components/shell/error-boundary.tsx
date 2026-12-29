import type { ErrorBoundaryProps } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

/** Last resort if a screen crashes. Uses plain styles so it cannot fail for the same reason. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={{ flex: 1, justifyContent: 'center', gap: 12, padding: 24, backgroundColor: '#093324' }}>
      <Text accessibilityRole="header" style={{ color: '#FFFDF2', fontSize: 24, fontWeight: '600' }}>This screen stopped working</Text>
      <Text style={{ color: '#FFFDF2CC', fontSize: 16 }}>Your scores are saved on this device. Reload the screen to carry on.</Text>
      <Text style={{ color: '#FFFDF299', fontSize: 13 }}>{error.message}</Text>
      <Pressable accessibilityRole="button" onPress={() => void retry()} style={{ alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center', borderRadius: 12, backgroundColor: '#FFFDF2', paddingHorizontal: 20 }}>
        <Text style={{ color: '#093324', fontSize: 16, fontWeight: '600' }}>Reload</Text>
      </Pressable>
    </View>
  );
}
