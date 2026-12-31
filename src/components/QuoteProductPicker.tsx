import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatPrice } from '../data/money';
import { addQuoteSelection, makeQuoteLine, matchingQuoteLine, quoteMode, lineSubtotal, quantityLabel, remainingPieceMinimum,
  parseQuoteAmount, quoteAmountError, quoteAmountInput, validQuoteAmount,
  CAKE_MIN_GRAMS, CAKE_STEP_GRAMS, PIECE_STEP, CAKE_MAX_GRAMS, MAX_QUOTE_UNITS } from '../data/quote';
import type { Product } from '../data/types';
import { useQuote } from '../state/QuoteContext';
import { useTheme } from '../theme/ThemeContext';
import type { ThemeColors } from '../theme/tokens';

export function QuoteProductPicker({ product }: { product: Product }) {
  const { colors } = useTheme();
  const styles = useStyles(colors);
  const { draft, ready, setDraft } = useQuote();
  const [selected, setSelected] = useState<string[]>([]);
  const [quantity, setQuantity] = useState('');
  const mode = quoteMode(product);
  const minFillings = mode === 'cake' ? Math.min(2, product.fillings.length) : Math.min(1, product.fillings.length);
  const maxFillings = mode === 'cake' ? 3 : 1;
  const existing = draft.lines.filter((line) => line.productId === product.id);
  const amount = mode ? (quantity.trim() ? parseQuoteAmount(mode, quantity) : 0) : null;
  const candidate = makeQuoteLine(product, selected, amount ?? 0);
  const canSelect = ready && candidate !== null && selected.length >= minFillings && selected.length <= maxFillings;
  const matching = candidate ? matchingQuoteLine(existing, candidate) : undefined;
  const minimum = mode === 'cake' ? CAKE_MIN_GRAMS : mode === 'pieces' ? remainingPieceMinimum(product, existing) : 1;
  const increment = mode === 'cake' ? CAKE_STEP_GRAMS : mode === 'pieces' ? PIECE_STEP : 1;
  const maximum = mode === 'cake' ? CAKE_MAX_GRAMS : MAX_QUOTE_UNITS - (matching?.amount ?? 0);
  const belowMinimum = mode === 'pieces' && /^\d+$/.test(quantity.trim()) && Number(quantity) < minimum;
  const quantityError = belowMinimum ? `Adicione pelo menos ${minimum.toLocaleString('pt-BR')} unidades para atingir o pedido mínimo.` :
    mode && amount === null ? quoteAmountError(mode) :
    mode && matching && amount !== null && amount > 0 && !validQuoteAmount(mode, matching.amount + amount)
      ? 'A quantidade total excede o limite permitido.' : null;
  const alreadySelected = !!matching && amount === 0;
  const canAdd = canSelect && amount !== null && !quantityError && !alreadySelected;
  const canDecrease = amount !== null && amount > minimum;
  const canIncrease = Math.max(minimum, (amount ?? 0) + increment) <= maximum;
  if (!mode) return <View style={styles.panel}>
    <Text style={styles.status}>Produto sem categoria</Text>
    <Text style={styles.hint}>O produto precisa de uma categoria para entrar no orçamento.</Text>
  </View>;

  function toggle(name: string) {
    setSelected((current) => current.includes(name) ? current.filter((value) => value !== name) :
      maxFillings === 1 ? [name] : current.length < maxFillings ? [...current, name] : current);
  }

  function add() {
    if (!candidate || !canAdd || amount === null) return;
    setDraft((current) => {
      const lines = addQuoteSelection(current.lines, product, selected, amount);
      return lines ? { ...current, lines } : current;
    });
    setQuantity('');
  }

  function step(direction: number) {
    if (!mode || (direction < 0 ? !canDecrease : !canIncrease)) return;
    const current = amount ?? 0;
    setQuantity(quoteAmountInput(mode, Math.max(minimum, current + direction * increment)));
  }

  return (
    <View style={styles.panel}>
      <>
        {product.fillings.length > 0 && <>
          <Text accessibilityRole="header" style={styles.title}>Sabores</Text>
          <Text style={styles.hint}>{mode === 'cake'
            ? `Escolha ${minFillings === 1 ? '1 a 3' : '2 a 3'} recheios. O maior preço por kg será aplicado.`
            : mode === 'whole-weight' ? 'Escolha um único recheio por torta.' : 'Escolha o sabor ou recheio.'}</Text>
          <View style={styles.table}>
            <View style={styles.tableHeader}>
              <Text style={[styles.columnHeading, styles.fillingName]}>Sabor / Recheio</Text>
              <Text style={[styles.columnHeading, styles.priceHeading]}>{product.category === 'bolos' ? 'Preço por kg' : 'Preço por cento'}</Text>
            </View>
            {product.fillings.map((filling) => {
              const active = selected.includes(filling.name);
              const disabled = filling.priceCents <= 0 || (maxFillings > 1 && selected.length >= maxFillings && !active);
              return <Pressable key={filling.name} accessibilityRole={maxFillings === 1 ? 'radio' : 'checkbox'}
                accessibilityState={{ checked: active, disabled }} disabled={disabled}
                onPress={() => toggle(filling.name)} style={[styles.tableRow, active && styles.selectedRow, disabled && styles.disabled]}>
                <Text style={[styles.tableCell, styles.fillingName]}>{filling.name}</Text>
                <Text style={[styles.priceColumn, styles.fillingPrice]}>{formatPrice(filling.priceCents)}</Text>
                <View style={[styles.radio, active && styles.radioSelected]}>
                  {active && <View style={styles.radioDot} />}
                </View>
              </Pressable>;
            })}
          </View>
        </>}
        {existing.length > 0 && <View style={styles.inQuote}>
          <View style={styles.statusRow}>
            <Ionicons name="checkmark-circle-outline" size={20} color={colors.primaryText} style={styles.smallIcon} />
            <Text style={styles.status}>Já está no orçamento</Text>
          </View>
          {existing.map((line) => <Text key={line.id} style={styles.hint}>
            {line.fillings.length ? `${line.fillings.join(', ')} · ` : ''}{line.amount === 0 ? 'Quantidade a definir' : quantityLabel(line)}
          </Text>)}
        </View>}
        <Text style={styles.status}>{mode === 'cake' ? 'Peso do bolo (kg, opcional)' : 'Quantidade (opcional)'}</Text>
        <View style={styles.quantityRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Diminuir quantidade a adicionar" disabled={!canDecrease}
          onPress={() => step(-1)} style={[styles.stepButton, !canDecrease && styles.disabled]}>
          <Ionicons name="remove" size={20} color={colors.primaryText} style={styles.smallIcon} />
        </Pressable>
        <TextInput accessibilityLabel={mode === 'cake' ? 'Peso do bolo em kg' : 'Quantidade a adicionar'}
          value={quantity} onChangeText={setQuantity}
          placeholder={mode === 'cake' ? 'Ex.: 1,5' : `Ex.: ${minimum}`}
          placeholderTextColor={colors.textMuted} keyboardType={mode === 'cake' ? 'decimal-pad' : 'number-pad'}
          onBlur={() => { if (amount !== null) setQuantity(quoteAmountInput(mode, amount)); }}
          style={[styles.input, quantityError && styles.inputError]} />
        <Pressable accessibilityRole="button" accessibilityLabel="Aumentar quantidade a adicionar" onPress={() => step(1)}
          disabled={!canIncrease} style={[styles.stepButton, !canIncrease && styles.disabled]}>
          <Ionicons name="add" size={20} color={colors.primaryText} style={styles.smallIcon} />
        </Pressable>
        </View>
        {quantityError && <Text accessibilityLiveRegion="polite" style={styles.error}>{quantityError}</Text>}
        {alreadySelected ? <Text style={styles.hint}>Já selecionado. Informe uma quantidade para adicionar mais.</Text> :
          <Text style={styles.hint}>Deixe em branco para definir a quantidade depois.</Text>}
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" disabled={!canAdd} onPress={add} style={[styles.button, !canAdd && styles.disabled]}>
            <Text numberOfLines={1} style={styles.buttonText}>Adicionar ao orçamento</Text>
            {canAdd && candidate && amount !== 0 && <Text style={styles.buttonPrice}>
              {candidate.mode === 'whole-weight' ? '≈ ' : ''}{formatPrice(lineSubtotal(candidate))}
            </Text>}
          </Pressable>
        </View>
      </>
    </View>
  );
}

const useStyles = (colors: ThemeColors) => useMemo(() => StyleSheet.create({
  panel: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 12, padding: 12, gap: 12 },
  title: { color: colors.primaryText, fontSize: 18, fontWeight: '700' },
  hint: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  status: { color: colors.primaryText, fontWeight: '700', fontSize: 14 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  inQuote: { backgroundColor: colors.surfaceAlt, padding: 12, borderRadius: 8, gap: 4 },
  quantityRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepButton: { width: 44, height: 44, borderRadius: 8, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, minWidth: 0, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, color: colors.text, borderRadius: 8, padding: 12, minHeight: 44, fontSize: 16 },
  inputError: { borderColor: colors.dangerText },
  error: { color: colors.dangerText, fontSize: 13 },
  smallIcon: { lineHeight: 20 },
  table: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.surface },
  tableHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: colors.surfaceAlt },
  columnHeading: { color: colors.textMuted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  priceHeading: { textAlign: 'right' },
  tableRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, minHeight: 44,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  selectedRow: { backgroundColor: colors.surfaceAlt },
  tableCell: { color: colors.text, fontSize: 14, fontWeight: '500' },
  fillingName: { flex: 1, minWidth: 0 },
  priceColumn: { width: 108, flexShrink: 1 },
  fillingPrice: { color: colors.primaryText, fontWeight: '700', fontSize: 14, textAlign: 'right' },
  radio: { width: 20, height: 20, borderRadius: 12, borderWidth: 1, borderColor: colors.textMuted, alignItems: 'center', justifyContent: 'center' },
  radioSelected: { borderColor: colors.primaryText },
  radioDot: { width: 12, height: 12, borderRadius: 8, backgroundColor: colors.primaryFill },
  actions: { gap: 8 },
  button: { backgroundColor: colors.primaryFill, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8,
    minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  buttonText: { color: colors.onPrimary, fontWeight: '700', lineHeight: 20, flexShrink: 1, minWidth: 0 },
  buttonPrice: { color: colors.onPrimary, fontWeight: '700', lineHeight: 20 },
  disabled: { opacity: 0.5 },
}), [colors]);
