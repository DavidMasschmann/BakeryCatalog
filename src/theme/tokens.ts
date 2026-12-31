export type ColorScheme = 'light' | 'dark';

export type ThemeColors = {
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  primaryFill: string;
  onPrimary: string;
  danger: string;
  dangerText: string;
  destructiveFill: string;
  destructiveText: string;
  onDestructive: string;
  chipBackground: string;
  chipText: string;
  glassSurface: string;
  glassHighlight: string;
  glassSheen: string;
  glassShadow: string;
  glassWash: string;
  /** Backing plate for the maroon monogram, which is too dark on a dark header. */
  logoBackground: string;
  shadow: string;
  scrim: string;
};

const darkAccent = '#b52f4b';
const darkAccentText = '#e8a5b3';

export const palettes: Record<ColorScheme, ThemeColors> = {
  light: {
    // Cream paper + the monogram's rouge (#773141, sampled from assets/icon.png).
    background: '#f7f1e6',
    surface: '#fffcf6',
    surfaceAlt: '#efe6d8',
    border: '#e3d7c6',
    text: '#2b1f20',
    textMuted: '#6e5d59',
    primary: '#773141',
    primaryText: '#773141',
    primaryFill: '#773141',
    onPrimary: '#fff8f1',
    danger: '#b3261e',
    dangerText: '#b3261e',
    destructiveFill: '#b3261e',
    destructiveText: '#b3261e',
    onDestructive: '#ffffff',
    chipBackground: '#f6e4e7',
    chipText: '#773141',
    glassSurface: 'rgba(255, 252, 246, 0.62)',
    glassHighlight: 'rgba(255, 255, 255, 0.94)',
    glassSheen: 'rgba(255, 255, 255, 0.38)',
    glassShadow: 'rgba(85, 45, 42, 0.10)',
    glassWash: 'rgba(133, 49, 69, 0.22)',
    logoBackground: '#fffcf6',
    shadow: '#000000',
    scrim: 'rgba(0, 0, 0, 0.48)',
  },
  dark: {
    // Warm charcoal with a saturated rouge accent.
    background: '#141110',
    surface: '#1f1a18',
    surfaceAlt: '#2b2421',
    border: '#3c332f',
    text: '#f2ebe5',
    textMuted: '#a99c96',
    primary: darkAccent,
    primaryText: darkAccentText,
    primaryFill: darkAccent,
    onPrimary: '#ffffff',
    danger: darkAccent,
    dangerText: darkAccentText,
    destructiveFill: '#b9362e',
    destructiveText: '#ffaaa2',
    onDestructive: '#ffffff',
    chipBackground: darkAccent,
    chipText: '#ffffff',
    glassSurface: 'rgba(43, 36, 33, 0.54)',
    glassHighlight: 'rgba(255, 229, 222, 0.24)',
    glassSheen: 'rgba(255, 229, 222, 0.09)',
    glassShadow: 'rgba(0, 0, 0, 0.25)',
    glassWash: 'rgba(181, 47, 75, 0.32)',
    logoBackground: '#f2e9dd',
    shadow: '#000000',
    scrim: 'rgba(0, 0, 0, 0.64)',
  },
};

export type ThemeMode = 'system' | 'light' | 'dark';
