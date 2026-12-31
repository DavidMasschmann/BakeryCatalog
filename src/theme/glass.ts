import { Platform } from 'react-native';
import type { ThemeColors } from './tokens';

export function glassCanvas(colors: ThemeColors) {
  return {
    backgroundColor: colors.background,
    ...(Platform.OS === 'web' ? {
      backgroundImage: [
        `radial-gradient(ellipse 640px 440px at 76% 6%, ${colors.glassWash}, transparent)`,
        `radial-gradient(ellipse 520px 380px at 4% 68%, ${colors.glassWash}, transparent)`,
      ].join(', '),
    } : null),
  };
}

export function glassSurface(colors: ThemeColors) {
  return Platform.OS === 'web' ? {
    backgroundColor: colors.glassSurface,
    backgroundImage: `linear-gradient(120deg, ${colors.glassSheen}, transparent 66%)`,
    backdropFilter: 'blur(16px)',
    boxShadow: `inset 0 1px 0 ${colors.glassHighlight}, 0 4px 16px ${colors.glassShadow}`,
  } : { backgroundColor: colors.surface };
}

export function glassPanel(colors: ThemeColors) {
  return { ...glassSurface(colors), borderColor: colors.border, borderWidth: 1, borderRadius: 20 };
}
