import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { formatPrice } from '../data/money';
import { lineSubtotal, resolveQuoteLine } from '../data/quote';
import type { Product } from '../data/types';
import { useQuote } from '../state/QuoteContext';
import { useTheme } from '../theme/ThemeContext';
import { glassSurface } from '../theme/glass';
import type { ThemeColors } from '../theme/tokens';
import { navigateWithQuoteTransition, QUOTE_DESKTOP_WIDTH } from '../navigation/quoteTransition';

export { QUOTE_DESKTOP_WIDTH };

export function QuoteHeaderButton({ publicMode }: { publicMode: boolean }) {
  const { colors } = useTheme();
  const styles = useStyles(colors);
  const { draft } = useQuote();
  return <Pressable accessibilityRole="button" accessibilityLabel={`Meu orçamento, ${draft.lines.length} itens`}
    onPress={() => navigateWithQuoteTransition('open', () => router.push(publicMode ? '/catalog/quote' : '/quote'))} style={styles.headerButton}>
    <Ionicons name="list-outline" size={20} color={colors.primaryText} style={styles.chevron} />
    <Text style={styles.headerText}>Orçamento{draft.lines.length ? ` (${draft.lines.length})` : ''}</Text>
  </Pressable>;
}

export function QuoteBar({ products, publicMode }: { products: readonly Product[]; publicMode: boolean }) {
  const { colors } = useTheme();
  const styles = useStyles(colors);
  const { draft } = useQuote();
  const { width } = useWindowDimensions();
  const byId = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const resolved = draft.lines.map((line) => resolveQuoteLine(line, byId.get(line.productId)));
  const total = resolved.reduce((sum, result) => sum + (result.unavailable ? 0 : lineSubtotal(result.line)), 0);
  const partial = resolved.some((result) => result.unavailable || result.line.amount === 0);
  const approximate = resolved.some((result) => !result.unavailable && result.line.mode === 'whole-weight' && result.line.amount > 0);
  if (width >= QUOTE_DESKTOP_WIDTH) return null;
  return <View style={styles.bar}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Meu orçamento, ${draft.lines.length} itens`}
      onPress={() => navigateWithQuoteTransition('open', () => router.push(publicMode ? '/catalog/quote' : '/quote'))} style={styles.button}>
      <View style={styles.titleRow}>
        <Ionicons name="list-outline" size={24} color={colors.onPrimary} style={styles.icon} />
        <View style={styles.copy}>
          <Text style={styles.title}>Meu orçamento ({draft.lines.length})</Text>
          <Text style={styles.detail}>{partial ? 'Total parcial' : 'Total estimado'}</Text>
        </View>
      </View>
      <Text style={styles.total}>{approximate ? '≈ ' : ''}{formatPrice(total)}</Text>
      <Ionicons name="chevron-up" size={20} color={colors.onPrimary} style={styles.chevron} />
    </Pressable>
  </View>;
}

const useStyles = (colors: ThemeColors) => useMemo(() => StyleSheet.create({
  bar: { paddingHorizontal: 8, paddingVertical: 4, ...glassSurface(colors), borderTopWidth: 1, borderColor: colors.border },
  button: { width: '100%', maxWidth: 1120, alignSelf: 'center', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 4, minHeight: 48,
    backgroundColor: colors.primaryFill, flexDirection: 'row', alignItems: 'center', gap: 8 },
  titleRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  copy: { flex: 1, minWidth: 0 },
  title: { color: colors.onPrimary, fontSize: 14, fontWeight: '700' },
  detail: { color: colors.onPrimary, fontSize: 12 },
  total: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
  icon: { lineHeight: 24 },
  chevron: { lineHeight: 20 },
  headerButton: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 8 },
  headerText: { fontSize: 14, fontWeight: '600', color: colors.primaryText },
}), [colors]);
