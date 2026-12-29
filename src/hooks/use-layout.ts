import { useWindowDimensions } from 'react-native';

/** Responsive breakpoints, in dp. Recalculated on rotation, folding and split screen. */
export function useLayout() {
  const { width, height, fontScale } = useWindowDimensions();
  const tablet = width >= 768;
  return {
    width,
    height,
    fontScale,
    small: width < 360,
    tablet,
    /** Room for a permanently visible sidebar. */
    wide: width >= 1024,
    landscapePhone: width > height && height < 500,
    /** Page gutter. */
    gutter: width < 360 ? 12 : tablet ? 24 : 16,
    /** Columns for lists of cards. */
    columns: width >= 1200 ? 3 : tablet ? 2 : 1,
  };
}
