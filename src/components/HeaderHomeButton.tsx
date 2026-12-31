import { usePathname, useRouter } from 'expo-router';
import { Image, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import icon from '../../assets/icon.png';
import { useTheme } from '../theme/ThemeContext';
import { navigateWithQuoteTransition, QUOTE_DESKTOP_WIDTH } from '../navigation/quoteTransition';

/**
 * Shop monogram on the far left of every header. Tapping it returns to the
 * catalog; on nested screens it sits next to a back chevron, because setting a
 * custom `headerLeft` hides the native-stack back button.
 *
 * The monogram is maroon with a transparent background, which nearly vanishes on
 * the dark palette, so it gets a light backing plate.
 */
export function HeaderHomeButton({ routeName }: { routeName?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const name = routeName ?? (pathname === '/' ? 'index' : pathname === '/catalog' ? 'catalog/index' : pathname.slice(1));
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const isQuote = name === 'quote' || name === 'catalog/quote';
  const closeQuote = width < QUOTE_DESKTOP_WIDTH && isQuote;

  const home = name.startsWith('catalog/') ? '/catalog' : '/';
  const isHome = name === 'index' || name === 'catalog/index';
  // Always show the back affordance off-home; `canGoBack()` during render can be
  // stale on web, so it is only consulted when the button is pressed.
  const showBack = !isHome;

  function goBack() {
    const navigate = () => {
      if (router.canGoBack()) router.back();
      else router.navigate(home);
    };
    if (isQuote) navigateWithQuoteTransition('close', navigate);
    else navigate();
  }

  return (
    <View style={styles.row}>
      {showBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={closeQuote ? 'Fechar orçamento' : 'Voltar'}
          hitSlop={12}
          onPress={goBack}
          style={({ pressed }) => [styles.backButton, closeQuote && styles.closeButton,
            closeQuote && { backgroundColor: colors.surfaceAlt, borderColor: colors.border }, pressed && styles.pressed]}
        >
          <View style={[styles.chevron, closeQuote && styles.downChevron, { borderColor: colors.text }]} />
        </Pressable>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Início do catálogo"
        hitSlop={8}
        disabled={isHome}
        onPress={() => isQuote ? navigateWithQuoteTransition('close', () => router.navigate(home)) : router.navigate(home)}
        style={({ pressed }) => [
          styles.logoButton,
          { backgroundColor: colors.logoBackground },
          pressed && styles.pressed,
        ]}
      >
        <Image source={icon} resizeMode="contain" style={styles.logo} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingRight: 8,
    // Match the right-hand menu: 8px from the screen edge to the monogram, just
    // as the headerRight container keeps an 8px right margin.
    ...(Platform.OS === 'web' ? { marginLeft: 8 } : null),
  },
  backButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  closeButton: { borderRadius: 16, borderWidth: 1 },
  // A rotated square with two borders draws a crisp chevron without an icon font.
  chevron: {
    width: 8,
    height: 8,
    borderLeftWidth: 2,
    borderBottomWidth: 2,
    transform: [{ rotate: '45deg' }],
    marginLeft: 4,
  },
  downChevron: { transform: [{ rotate: '-45deg' }], marginLeft: 0, marginBottom: 4 },
  logoButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: { width: 24, height: 24 },
  pressed: { opacity: 0.6 },
});
