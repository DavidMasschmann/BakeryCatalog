import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider as NavigationThemeProvider,
} from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useMemo } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFonts } from 'expo-font';
import { ActivityIndicator, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { HeaderHomeButton } from '../components/HeaderHomeButton';
import { AuthProvider } from '../state/AuthContext';
import { CatalogProvider } from '../state/CatalogContext';
import { RoleProvider } from '../state/RoleContext';
import { QuoteProvider } from '../state/QuoteContext';
import { ThemeProvider, useTheme } from '../theme/ThemeContext';
import { glassSurface } from '../theme/glass';
import { QUOTE_DESKTOP_WIDTH } from '../navigation/quoteTransition';

function ThemedStack() {
  const { colors, scheme } = useTheme();
  const { width } = useWindowDimensions();
  const quoteAnimation = width >= QUOTE_DESKTOP_WIDTH ? 'slide_from_right' : 'slide_from_bottom';
  // Web keeps the previous route mounted and visible while the quote slides.
  const quotePresentation = Platform.OS === 'web' ? 'transparentModal' : 'card';
  const [iconsReady, iconError] = useFonts({ ...Ionicons.font, ...MaterialCommunityIcons.font });

  // Without this, React Navigation's stock #f2f2f2 background shows through
  // edges, transitions and screens that do not paint their own background.
  const navigationTheme = useMemo(() => {
    const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.primary,
        background: colors.background,
        card: colors.surface,
        text: colors.text,
        border: colors.border,
        notification: colors.danger,
      },
    };
  }, [colors, scheme]);

  if (!iconsReady && !iconError) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
      <ActivityIndicator color={colors.primary} />
    </View>;
  }

  return (
    <NavigationThemeProvider value={navigationTheme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={({ route }) => ({
          headerStyle: { backgroundColor: colors.surface },
          headerShadowVisible: false,
          headerBackground: () => <View style={[StyleSheet.absoluteFill, {
            ...glassSurface(colors), borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth,
          }]} />,
          headerTintColor: colors.text,
          headerTitleStyle: { color: colors.text },
          contentStyle: { backgroundColor: colors.background },
          headerLeft: () => <HeaderHomeButton routeName={route.name} />,
        })}
      >
        <Stack.Screen name="index" options={{ title: 'Catálogo de Produtos' }} />
        <Stack.Screen name="product/[id]" options={{ title: 'Produto' }} />
        <Stack.Screen name="quote" options={{ title: 'Orçamento', animation: quoteAnimation, presentation: quotePresentation }} />
        <Stack.Screen name="catalog/index" options={{ title: 'Catálogo de Produtos' }} />
        <Stack.Screen name="catalog/product/[id]" options={{ title: 'Produto' }} />
        <Stack.Screen name="catalog/quote" options={{ title: 'Orçamento', animation: quoteAnimation, presentation: quotePresentation }} />
        <Stack.Screen name="settings" options={{ title: 'Configurações' }} />
        <Stack.Screen name="redirect" options={{ headerShown: false }} />
      </Stack>
    </NavigationThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <RoleProvider>
        <AuthProvider>
          <CatalogProvider>
            <QuoteProvider>
              <ThemedStack />
            </QuoteProvider>
          </CatalogProvider>
        </AuthProvider>
      </RoleProvider>
    </ThemeProvider>
  );
}
