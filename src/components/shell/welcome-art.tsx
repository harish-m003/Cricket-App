import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';

/** A floodlit wicket seen from the bowler's end, with the ball arriving on opening. */
export function WelcomeArt({ width, height }: { width: number; height: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    // Reanimated jumps straight to the end when reduced motion is on.
    t.set(withDelay(250, withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) })));
  }, [t]);
  const cx = width / 2;
  const horizon = height * 0.3;
  const base = height * 0.74; // where the stumps meet the ground
  const stumpH = Math.min(height * 0.3, width * 0.62);
  const gap = stumpH * 0.2;
  const w = stumpH * 0.055;
  const ball = Math.max(28, stumpH * 0.2);
  const end = { x: cx + gap * 2.5, y: base - ball * 0.55 };
  const style = useAnimatedStyle(() => {
    const p = t.get();
    return {
      transform: [
        { translateX: end.x - ball / 2 + (1 - p) * width * 0.35 },
        { translateY: end.y - ball / 2 - (1 - p) * height * 0.5 - Math.sin(p * Math.PI) * height * 0.06 },
        { rotate: `${p * 540}deg` },
        { scale: 0.45 + p * 0.55 },
      ],
      opacity: Math.min(1, p * 4),
    };
  });
  return (
    <View style={{ width, height, overflow: 'hidden' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#04150E" /><Stop offset="1" stopColor="#0B3A28" /></LinearGradient>
          <LinearGradient id="grass" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#0E5238" /><Stop offset="1" stopColor="#093324" /></LinearGradient>
          <LinearGradient id="strip" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#A88D5C" /><Stop offset="1" stopColor="#D9BE86" /></LinearGradient>
          <RadialGradient id="lamp" cx="50%" cy="50%" r="50%"><Stop offset="0" stopColor="#F4FFE9" stopOpacity="0.32" /><Stop offset="1" stopColor="#F4FFE9" stopOpacity="0" /></RadialGradient>
        </Defs>
        <Rect width={width} height={height} fill="url(#sky)" />
        <Ellipse cx={width * 0.1} cy={height * 0.09} rx={width * 0.7} ry={height * 0.2} fill="url(#lamp)" />
        <Ellipse cx={width * 0.9} cy={height * 0.09} rx={width * 0.7} ry={height * 0.2} fill="url(#lamp)" />
        <Rect y={horizon} width={width} height={height - horizon} fill="url(#grass)" />
        {[0.05, 0.14, 0.27, 0.45].map((d, i) => (
          <Rect key={d} y={horizon + (height - horizon) * d} width={width} height={(height - horizon) * (0.04 + i * 0.035)} fill="#FFFFFF" opacity={0.035} />
        ))}
        <Polygon points={`${cx - width * 0.05},${horizon} ${cx + width * 0.05},${horizon} ${cx + width * 0.42},${height} ${cx - width * 0.42},${height}`} fill="url(#strip)" />
        <Path d={`M${cx - width * 0.36} ${base + height * 0.075}H${cx + width * 0.36}`} stroke="#FFFDF2" strokeWidth={4} opacity={0.9} />
        <Ellipse cx={cx} cy={base} rx={gap * 2} ry={gap * 0.28} fill="#000000" opacity={0.18} />
        {[-1, 0, 1].map((k) => (
          <Rect key={k} x={cx + k * gap - w / 2} y={base - stumpH} width={w} height={stumpH} rx={w / 2} fill="#F3E2BC" />
        ))}
        {[-0.5, 0.5].map((k) => (
          <Rect key={k} x={cx + k * gap - gap * 0.42} y={base - stumpH - w * 0.6} width={gap * 0.84} height={w * 0.7} rx={w * 0.35} fill="#D9BE86" />
        ))}
        <Ellipse cx={end.x} cy={base} rx={ball * 0.55} ry={ball * 0.12} fill="#000000" opacity={0.25} />
      </Svg>
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: ball, height: ball }, style]}>
        <Svg width={ball} height={ball} viewBox="0 0 40 40">
          <Circle cx={20} cy={20} r={19} fill="#BE232D" />
          <Path d="M14 3C9 12 9 28 14 37M26 3c5 9 5 25 0 34" stroke="#F6DCD0" strokeWidth={1.6} strokeDasharray="2.5 2" fill="none" />
          <Circle cx={14} cy={13} r={5} fill="#FFFFFF" opacity={0.18} />
        </Svg>
      </Animated.View>
    </View>
  );
}
