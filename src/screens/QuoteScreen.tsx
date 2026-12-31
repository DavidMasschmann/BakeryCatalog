import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { navigateWithQuoteTransition } from '../navigation/quoteTransition';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput,
  type GestureResponderEvent, type ViewStyle,
  View, useWindowDimensions,
} from 'react-native';
import { formatPrice } from '../data/money';
import { EventCalendar } from '../components/EventCalendar';
import { DismissibleModal } from '../components/DismissibleModal';
import { EventTimePicker } from '../components/EventTimePicker';
import {
  CAKE_MAX_GRAMS, CAKE_MIN_GRAMS, CAKE_STEP_GRAMS, MAX_EVENT_LOCATION_LENGTH, MAX_QUOTE_UNITS, PIECE_STEP, distributeCakes,
  distributePieces, editQuoteFillings, emptyQuote, fillingPrice, formatEventDate, lineSubtotal, quantityLabel, quoteMode, quoteShareUrl,
  parseQuoteAmount, quoteAmountError, quoteAmountInput, quoteLineIssues, remainingPieceMinimum, resolveQuoteLine, suggestedQuantities, validQuoteAmount, validateQuoteEvent, validateQuoteLines,
  type Appetite, type QuoteEvent, type QuoteLine,
} from '../data/quote';
import { CATEGORIES, type Category } from '../data/categories';
import type { Product } from '../data/types';
import { useCatalog } from '../state/CatalogContext';
import { usePublicCatalog } from '../state/usePublicCatalog';
import { useQuote } from '../state/QuoteContext';
import { useTheme } from '../theme/ThemeContext';
import type { ThemeColors } from '../theme/tokens';

const appetiteLabels = ['Pouco', 'Moderado', 'Normal', 'Bastante', 'Muito'];
const clampAppetite = (level: number) => Math.max(1, Math.min(5, level)) as Appetite;

export default function QuoteScreen({ publicMode = false }: { publicMode?: boolean }) {
  const privateCatalog = useCatalog();
  const published = usePublicCatalog(publicMode);
  const source = publicMode ? published : privateCatalog;
  const { products, loading } = source;
  const { draft, setDraft, ready } = useQuote();
  const { colors } = useTheme();
  const styles = useStyles(colors);
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const [preview, setPreview] = useState<{ lines: QuoteLine[]; category: Category; target: number } | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const byId = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const resolved = draft.lines.map((original) => {
    const product = byId.get(original.productId);
    return { original, product, ...resolveQuoteLine(original, product) };
  });
  const groups = [
    ...CATEGORIES.map(({ value, label }) => ({ value, label })),
    { value: null, label: 'Outros' },
  ].map(({ value, label }) => ({
    label,
    items: resolved.filter(({ product, line }) =>
      (product?.category ?? (line.mode === 'pieces' ? null : 'bolos')) === value),
  })).filter(({ items }) => items.length > 0);
  const currentLines = resolved.filter((result) => !result.unavailable).map((result) => result.line);
  const hasChanges = resolved.some((result) => result.changed);
  const issues = loading ? [] : quoteLineIssues(draft.lines, products);
  const eventErrors = validateQuoteEvent(draft.event);
  const hasEventErrors = Object.keys(eventErrors).length > 0;
  const canShare = draft.lines.length > 0 && !issues.length && !hasEventErrors && !hasChanges && !sharing;
  const total = currentLines.reduce((sum, line) => sum + lineSubtotal(line), 0);
  const approximate = currentLines.some((line) => line.mode === 'whole-weight' && line.amount > 0);
  const pendingQuantity = draft.lines.some((line) => line.amount === 0);
  const suggestions = suggestedQuantities(draft.event);
  const quantifiedLines = currentLines.filter((line) => validQuoteAmount(line.mode, line.amount));

  function updateEvent<K extends keyof QuoteEvent>(key: K, value: QuoteEvent[K]) {
    setPreview(null);
    setDraft((current) => current.event[key] === value ? current :
      { ...current, event: { ...current.event, [key]: value } });
  }

  function updateLineAmount(id: string, amount: number) {
    setPreview(null);
    setDraft((current) => ({ ...current, lines: current.lines.map((line) => {
      if (line.id !== id || !validQuoteAmount(line.mode, amount)) return line;
      const product = byId.get(line.productId);
      if (line.mode === 'pieces' && product && amount < remainingPieceMinimum(product, current.lines, id)) return line;
      return { ...line, amount };
    }) }));
  }

  function updateLineFillings(line: QuoteLine, product: Product, fillings: string[]): boolean {
    if (!editQuoteFillings(draft.lines, product, line.id, fillings)) return false;
    setPreview(null);
    setDraft((current) => {
      const lines = editQuoteFillings(current.lines, product, line.id, fillings);
      return lines ? { ...current, lines } : current;
    });
    return true;
  }

  function removeLine(id: string) {
    setPreview(null);
    setDraft((current) => ({ ...current, lines: current.lines.filter((line) => line.id !== id) }));
  }

  function categoryAmount(lines: readonly QuoteLine[], category: Category): number {
    return lines.reduce((sum, line) => {
      if (category === 'bolos') return sum + (line.mode === 'cake' ? line.amount : 0);
      return sum + (line.mode === 'pieces' && byId.get(line.productId)?.category === category ? line.amount : 0);
    }, 0);
  }

  function showDistribution(category: Category, target: number) {
    const lines = category === 'bolos' ? distributeCakes(draft.lines, target) :
      distributePieces(draft.lines, products, category, target);
    setPreview({ lines, category, target });
  }

  async function share() {
    if (!canShare) return;
    setSharing(true);
    setShareError(null);
    try {
      const latest = publicMode ? (await published.refresh()).products : products;
      const latestById = new Map(latest.map((product) => [product.id, product]));
      const checked = draft.lines.map((line) => resolveQuoteLine(line, latestById.get(line.productId)));
      if (checked.some((result) => result.changed || result.unavailable) || validateQuoteLines(draft.lines, latest).length) {
        setShareError('O catálogo mudou. Revise os produtos e preços antes de compartilhar.');
        return;
      }
      await Linking.openURL(quoteShareUrl({ ...draft, lines: checked.map((result) => result.line) }));
    } catch {
      setShareError('Não foi possível abrir o WhatsApp ou verificar os preços. Tente novamente.');
    } finally {
      setSharing(false);
    }
  }

  const event = draft.event;
  const catalogPath = publicMode ? '/catalog' : '/';
  if (!ready || loading) return <ActivityIndicator style={styles.loader} color={colors.primary} />;

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.content}>
          <View style={styles.heading}>
            <View style={styles.headingCopy}>
              <Text style={styles.title}>Planeje seu evento</Text>
              <Text style={styles.muted}>Escolha os produtos e estime o custo para sua festa.</Text>
            </View>
          </View>
          <View style={[styles.columns, wide && styles.columnsWide]}>
            <View style={[styles.column, wide && styles.columnWide]}>
              <View style={styles.panel}>
                <Text style={styles.sectionTitle}>Detalhes do evento</Text>
                <EventInput label="Número de convidados" value={event.guests} placeholder="Ex.: 30"
                  onChange={(value) => updateEvent('guests', value.replace(/\D/g, '').slice(0, 5))}
                  numeric error={eventErrors.guests} />
                <EventInput label="Data do evento" value={event.date} placeholder="DD/MM/AAAA"
                  onChange={(value) => updateEvent('date', formatEventDate(value))}
                  picker="date" numeric completeLength={10} error={eventErrors.date} />
                <Text style={styles.label}>Como deseja receber?</Text>
                <View style={styles.choices}>
                  {(['pickup', 'delivery'] as const).map((service) => (
                    <Pressable accessibilityRole="button" key={service} accessibilityState={{ selected: event.service === service }}
                      onPress={() => updateEvent('service', event.service === service ? null : service)}
                      style={[styles.chip, event.service === service && styles.selected]}>
                      <Text style={[styles.chipText, event.service === service && styles.selectedText]}>{service === 'pickup' ? 'Retirada' : 'Entrega'}</Text>
                    </Pressable>
                  ))}
                </View>
                {event.service === 'delivery' && <>
                  <EventInput label="Local de entrega" value={event.location} placeholder="Endereço ou local do evento"
                    onChange={(value) => updateEvent('location', value)} maxLength={MAX_EVENT_LOCATION_LENGTH}
                    error={eventErrors.location} />
                  <EventInput label="Horário desejado" value={event.time} placeholder="HH:MM"
                    onChange={(value) => updateEvent('time', value)} picker="time" error={eventErrors.time} />
                </>}
              </View>
              <View style={styles.panel}>
                <Text style={styles.sectionTitle}>Sugestões de quantidade</Text>
                <BooleanChoice label="Haverá outras comidas no evento?" value={event.otherFood} onChange={(value) => updateEvent('otherFood', value)} />
                <BooleanChoice label="Os convidados terão comido recentemente?" value={event.recentMeal} onChange={(value) => updateEvent('recentMeal', value)} />
                <Text style={styles.label}>Quanto os convidados costumam comer?</Text>
                <AppetiteSlider value={event.appetite} onChange={(value) => updateEvent('appetite', value)} />
                {suggestions ? <>
                  <Text style={styles.muted}>Sugestões para {event.guests} convidados.</Text>
                  {([
                    { category: 'bolos', label: 'Bolo doce', target: suggestions.cakeGrams },
                    { category: 'doces', label: 'Doces', target: suggestions.doces },
                    { category: 'salgados', label: 'Salgados', target: suggestions.salgados },
                  ] as const).map(({ category, label, target }) => {
                    const amount = categoryAmount(quantifiedLines, category);
                    const selected = draft.lines.some((line) => category === 'bolos' ? line.mode === 'cake' :
                      line.mode === 'pieces' && byId.get(line.productId)?.category === category);
                    const display = (value: number) => category === 'bolos' ? `${(value / 1000).toLocaleString('pt-BR')} kg` : `${value.toLocaleString('pt-BR')} un.`;
                    const percent = Math.min(100, Math.floor(amount / target * 100));
                    const status = amount < target ? `Restante: ${display(target - amount)}`
                      : amount > target ? `${display(amount - target)} acima da sugestão` : 'Sugestão atingida';
                    return <View key={category} style={styles.target}>
                      <View style={styles.targetHeader}>
                        <Text style={styles.label}>{label}</Text>
                        <Pressable accessibilityRole="button" accessibilityLabel={`Distribuir ${label.toLowerCase()}`}
                          disabled={!selected} onPress={() => showDistribution(category, target)}
                          style={[styles.smallButton, !selected && styles.disabled]}>
                          <Text style={styles.secondaryText}>Distribuir</Text>
                        </Pressable>
                      </View>
                      <Text style={styles.muted}><Text style={styles.targetValue}>{display(amount)}</Text> de {display(target)} da sugestão</Text>
                      <View accessibilityRole="progressbar" accessibilityLabel={`Progresso de ${label.toLowerCase()}`}
                        accessibilityValue={{ min: 0, max: 100, now: percent }} style={styles.targetTrack}>
                        <View style={[styles.targetFill, { width: `${percent}%` }]} />
                      </View>
                      <Text style={styles.muted}>{status}</Text>
                    </View>;
                  })}
                </> : <Text style={styles.muted}>Informe o número de convidados para receber sugestões.</Text>}
                {preview && <View style={styles.preview}>
                  <Text style={styles.label}>Prévia da distribuição</Text>
                  <Text style={styles.muted}>{preview.category === 'bolos'
                    ? `${preview.lines.filter((line) => line.mode === 'cake').length} bolo(s), ${(categoryAmount(preview.lines, 'bolos') / 1000).toLocaleString('pt-BR')} kg no total.`
                    : `${categoryAmount(preview.lines, preview.category)} unidades no total.`}</Text>
                  {categoryAmount(preview.lines, preview.category) > preview.target && <Text style={styles.muted}>A quantidade aumenta para respeitar os mínimos dos produtos selecionados.</Text>}
                  {preview.lines.filter((line) => preview.category === 'bolos' ? line.mode === 'cake' : line.mode === 'pieces' && byId.get(line.productId)?.category === preview.category)
                    .map((line) => <Text key={line.id} style={styles.body}>{line.name}{line.fillings.length ? ` · ${line.fillings.join(', ')}` : ''} — {quantityLabel(line)}</Text>)}
                  <View style={styles.choices}>
                    <Pressable accessibilityRole="button" onPress={() => { setDraft((current) => ({ ...current, lines: preview.lines })); setPreview(null); }} style={styles.primary}>
                      <Text style={styles.primaryText}>Aplicar quantidades</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" onPress={() => setPreview(null)} style={styles.secondary}>
                      <Text style={styles.secondaryText}>Cancelar</Text>
                    </Pressable>
                  </View>
                </View>}
              </View>
            </View>
            <View style={[styles.column, wide && styles.columnWide]}>
              <View style={styles.panel}>
                <View style={styles.heading}>
                  <View style={styles.headingCopy}>
                    <Text style={styles.quoteTitle}>Seu orçamento</Text>
                    <Text style={styles.muted}>{draft.lines.length} {draft.lines.length === 1 ? 'item' : 'itens'}</Text>
                  </View>
                  <View style={styles.choices}>
                    <Pressable accessibilityRole="button" onPress={() => navigateWithQuoteTransition('close', () => router.push(catalogPath))} style={styles.secondary}>
                      <Ionicons name="add" size={20} color={colors.primaryText} style={styles.icon} />
                      <Text style={styles.secondaryText}>Adicionar produto</Text>
                    </Pressable>
                    {draft.lines.length > 0 && <Pressable accessibilityRole="button" onPress={() => setConfirmClear(true)}
                      style={[styles.secondary, styles.clearQuote]}>
                      <Ionicons name="trash-outline" size={20} color={colors.dangerText} style={styles.icon} />
                      <Text style={styles.clearQuoteText}>Limpar orçamento</Text>
                    </Pressable>}
                  </View>
                </View>
                {publicMode && published.error && <Text style={styles.error}>{published.error}</Text>}
                {hasChanges && <View style={styles.preview}>
                  <Text style={styles.label}>O catálogo foi atualizado</Text>
                  <Text style={styles.muted}>Revise os novos preços antes de compartilhar.</Text>
                  <Pressable accessibilityRole="button" onPress={() => {
                    setDraft((current) => ({ ...current, lines: current.lines.map((line) => {
                      const result = resolveQuoteLine(line, byId.get(line.productId));
                      return result.unavailable ? line : result.line;
                    }) }));
                    setPreview(null);
                  }} style={styles.primary}><Text style={styles.primaryText}>Confirmar preços atualizados</Text></Pressable>
                </View>}
                {!draft.lines.length && <View style={styles.empty}>
                  <Ionicons name="basket-outline" size={40} color={colors.textMuted} style={styles.emptyIcon} />
                  <Text style={styles.label}>Seu orçamento está vazio</Text>
                  <Text style={styles.muted}>Escolha os produtos e recheios do catálogo.</Text>
                  <Pressable accessibilityRole="button" onPress={() => navigateWithQuoteTransition('close', () => router.push(catalogPath))} style={styles.primary}>
                    <Text style={styles.primaryText}>Explorar catálogo</Text>
                  </Pressable>
                </View>}
                {groups.map(({ label, items }) => <View key={label} style={styles.quoteGroup}>
                  <Text accessibilityRole="header" style={styles.quoteGroupLabel}>{label}</Text>
                  {items.map(({ line, original, product, changed, unavailable }) => <QuoteLineEditor key={line.id}
                    line={line} original={original} changed={changed} unavailable={unavailable} product={product}
                    warnings={issues.filter((issue) => issue.lineId === line.id).map((issue) => issue.message)}
                    pieceMinimum={line.mode === 'pieces' && product ? remainingPieceMinimum(product, draft.lines, line.id) : PIECE_STEP}
                    onAmountChange={(amount) => updateLineAmount(line.id, amount)}
                    onFillingsChange={(fillings) => !!product && updateLineFillings(line, product, fillings)}
                    onRemove={() => removeLine(line.id)} />)}
                </View>)}
              </View>
            </View>
          </View>
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <View style={styles.footerInner}>
          <View style={styles.footerCopy}>
            <Text style={styles.muted}>{pendingQuantity ? 'Total parcial' : 'Total estimado'}</Text>
            <Text style={styles.total} accessibilityLiveRegion="polite">{approximate ? '≈ ' : ''}{formatPrice(total)}</Text>
            {hasEventErrors && <Text style={styles.error}>Revise os dados do evento.</Text>}
            {shareError && <Text style={styles.error}>{shareError}</Text>}
          </View>
          <Pressable accessibilityRole="button" disabled={!canShare}
            onPress={() => void share()} style={[styles.primary, styles.footerButton, !canShare && styles.disabled]}>
            <Ionicons name="logo-whatsapp" size={20} color={colors.onPrimary} style={styles.icon} />
            <Text style={styles.primaryText}>{sharing ? 'Verificando…' : 'Enviar no WhatsApp'}</Text>
          </Pressable>
        </View>
      </View>
      {confirmClear && <DismissibleModal onClose={() => setConfirmClear(false)}>
          <View style={styles.confirmCard} accessibilityViewIsModal>
            <Text style={styles.sectionTitle}>Limpar orçamento?</Text>
            <Text style={styles.body}>Todos os itens e dados do evento serão apagados.</Text>
            <View style={styles.confirmActions}>
              <Pressable accessibilityRole="button" onPress={() => setConfirmClear(false)} style={styles.secondary}>
                <Text style={styles.secondaryText}>Cancelar</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => {
                setDraft(emptyQuote());
                setPreview(null);
                setShareError(null);
                setConfirmClear(false);
              }} style={styles.danger}>
                <Text style={styles.dangerText}>Limpar orçamento</Text>
              </Pressable>
            </View>
          </View>
      </DismissibleModal>}
    </View>
  );
}

function EventInput({ label, value, placeholder, onChange, numeric, completeLength, maxLength, error, picker }: {
  label: string; value: string; placeholder: string; onChange: (value: string) => void;
  numeric?: boolean; completeLength?: number; maxLength?: number; error?: string; picker?: 'date' | 'time';
}) {
  const { colors } = useTheme();
  const styles = useStyles(colors);
  const [focused, setFocused] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const visibleError = error && (!focused || completeLength === undefined || value.length >= completeLength);
  return <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    {picker === 'time' ? <Pressable accessibilityRole="button" accessibilityLabel="Selecionar horário de entrega"
      accessibilityValue={{ text: value || 'A definir' }} onPress={() => setPickerOpen(true)} style={[styles.inputRow, styles.timeTrigger]}>
      <Text style={[styles.input, styles.inputWithAction, styles.textInputCursor, visibleError && styles.inputError, !value && styles.inputPlaceholder]}>
        {value || placeholder}
      </Text>
      <View style={styles.pickerButton}>
        <Ionicons name="time-outline" size={24} color={colors.primaryText} style={styles.pickerIcon} />
      </View>
    </Pressable> : <View style={picker === 'date' && styles.inputRow}>
      <TextInput accessibilityLabel={label} value={value} placeholder={placeholder}
        placeholderTextColor={colors.textMuted} onChangeText={onChange}
        keyboardType={numeric ? 'number-pad' : 'default'} maxLength={maxLength}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        style={[styles.input, picker === 'date' && [styles.inputWithAction, styles.textInputCursor], visibleError && styles.inputError]} />
      {picker === 'date' && <Pressable accessibilityRole="button" accessibilityLabel="Abrir calendário"
        onPress={() => setPickerOpen(true)} style={styles.pickerButton}>
        <Ionicons name="calendar-outline" size={24} color={colors.primaryText} style={styles.pickerIcon} />
      </Pressable>}
    </View>}
    {pickerOpen && picker === 'date' && <EventCalendar value={value} onSelect={onChange} onClose={() => setPickerOpen(false)} />}
    {pickerOpen && picker === 'time' && <EventTimePicker value={value} onSelect={onChange} onClose={() => setPickerOpen(false)} />}
    {visibleError && <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
  </View>;
}

function BooleanChoice({ label, value, onChange }: { label: string; value: boolean | null; onChange: (value: boolean | null) => void }) {
  const { colors } = useTheme();
  const styles = useStyles(colors);
  return <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <View style={styles.choices}>
      {[true, false].map((option) => <Pressable key={String(option)} accessibilityRole="button"
        accessibilityState={{ selected: value === option }} onPress={() => onChange(value === option ? null : option)}
        style={[styles.chip, value === option && styles.selected]}>
        <Text style={[styles.chipText, value === option && styles.selectedText]}>{option ? 'Sim' : 'Não'}</Text>
      </Pressable>)}
    </View>
  </View>;
}

function AppetiteSlider({ value, onChange }: { value: Appetite; onChange: (value: Appetite) => void }) {
  const { colors } = useTheme();
  const styles = useStyles(colors);
  const [trackWidth, setTrackWidth] = useState(0);
  const progress = `${(value - 1) * 25}%` as const;
  function drag(event: GestureResponderEvent) {
    if (trackWidth) onChange(clampAppetite(1 + Math.round(event.nativeEvent.locationX / trackWidth * 4)));
  }
  return <View style={styles.field}>
    <View style={styles.sliderOuter}>
      <View accessibilityRole="adjustable" accessibilityLabel={`Apetite dos convidados: ${appetiteLabels[value - 1]}`}
        accessibilityValue={{ min: 1, max: 5, now: value, text: appetiteLabels[value - 1] }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(action) => onChange(clampAppetite(value + (action.nativeEvent.actionName === 'increment' ? 1 : -1)))}
        onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={drag} onResponderMove={drag} style={styles.sliderTrack}>
        <View pointerEvents="none" style={[styles.sliderFilled, { width: progress }]} />
        <View pointerEvents="none" style={[styles.sliderThumb, { left: progress }]} />
      </View>
    </View>
    <View style={styles.slider}>
      {appetiteLabels.map((label, index) => (
        <Pressable key={label} accessibilityRole="button" accessibilityLabel={label}
          accessibilityState={{ selected: value === index + 1 }}
          onPress={() => onChange((index + 1) as Appetite)} style={styles.sliderStep}>
          <Text style={[styles.sliderLabel, value === index + 1 && styles.sliderActive]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  </View>;
}

function QuoteLineEditor({ line, original, product, changed, unavailable, warnings, pieceMinimum, onAmountChange, onFillingsChange, onRemove }: {
  line: QuoteLine; original: QuoteLine; product?: Product; changed: boolean; unavailable: boolean;
  warnings: string[];
  pieceMinimum: number; onAmountChange: (amount: number) => void;
  onFillingsChange: (fillings: string[]) => boolean; onRemove: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles(colors);
  const [fillingDraft, setFillingDraft] = useState<string[] | null>(null);
  const [fillingError, setFillingError] = useState<string | null>(null);
  const [quantityError, setQuantityError] = useState<string | null>(null);
  const modeChanged = product && quoteMode(product) !== line.mode;
  const step = line.mode === 'cake' ? CAKE_STEP_GRAMS : line.mode === 'pieces' ? PIECE_STEP : 1;
  const lower = line.mode === 'cake' ? CAKE_MIN_GRAMS : line.mode === 'pieces' ? pieceMinimum : step;
  const upper = line.mode === 'cake' ? CAKE_MAX_GRAMS : MAX_QUOTE_UNITS;
  const maximumFillings = line.mode === 'cake' ? 3 : 1;
  const minimumFillings = line.mode === 'cake' ? Math.min(2, product?.fillings.length ?? 0) : 1;

  function getFillingPrice(names: string[]): number | null {
    if (!product || modeChanged || names.length < minimumFillings || names.length > maximumFillings ||
      new Set(names).size !== names.length ||
      !names.every((name) => product.fillings.some((filling) => filling.name === name && filling.priceCents > 0))) return null;
    return fillingPrice(product, names);
  }

  const draftPrice = fillingDraft ? getFillingPrice(fillingDraft) : null;

  function selectFilling(name: string) {
    setFillingError(null);
    setFillingDraft((current) => {
      if (!current) return current;
      if (maximumFillings === 1) return [name];
      if (current.includes(name)) return current.filter((value) => value !== name);
      return current.length < maximumFillings ? [...current, name] : current;
    });
  }

  function saveFillings() {
    if (!fillingDraft) return;
    const price = getFillingPrice(fillingDraft);
    if (price === null || price <= 0) return;
    if (onFillingsChange(fillingDraft)) setFillingDraft(null);
    else setFillingError('A quantidade combinada excede o limite permitido ou é inválida.');
  }
  return <View style={styles.line}>
    <View style={styles.heading}>
      <View style={styles.headingCopy}>
        <Text style={styles.lineTitle}>{line.name}</Text>
        {line.fillings.length > 0 && <Text style={styles.muted}>{line.fillings.join(' · ')}</Text>}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Remover ${line.name}`} onPress={onRemove} style={styles.iconButton}>
        <Ionicons name="trash-outline" size={20} color={colors.dangerText} style={styles.icon} />
      </Pressable>
    </View>
    {!unavailable && <>
      <Text style={styles.body}>{formatPrice(line.unitPriceCents)} / {line.mode === 'pieces' ? 'cento' : 'kg'}</Text>
      {line.mode === 'pieces' && <Text style={styles.muted}>Quantidade em múltiplos de 5.</Text>}
      {changed && <Text style={styles.error}>Preço anterior: {formatPrice(original.unitPriceCents)}</Text>}
      {line.mode === 'whole-weight' && <Text style={styles.muted}>Peso estimado de {((line.estimatedWeightGrams ?? 0) / 1000).toLocaleString('pt-BR')} kg por torta. O valor real pode variar.</Text>}
      <View style={styles.heading}>
        <View style={styles.stepper}>
          <Pressable accessibilityRole="button" accessibilityLabel="Diminuir quantidade" disabled={line.amount <= lower}
            onPress={() => { setQuantityError(null); onAmountChange(Math.max(lower, line.amount - step)); }} style={[styles.iconButton, line.amount <= lower && styles.disabled]}>
            <Ionicons name="remove" size={20} color={colors.primaryText} style={styles.icon} />
          </Pressable>
          <QuantityInput key={`${line.id}-${line.amount}`} line={line} minimum={lower} onChange={onAmountChange}
            error={quantityError} onError={setQuantityError} />
          <Pressable accessibilityRole="button" accessibilityLabel="Aumentar quantidade" disabled={line.amount >= upper}
            onPress={() => { setQuantityError(null); onAmountChange(Math.min(upper, Math.max(lower, line.amount + step))); }} style={[styles.iconButton, line.amount >= upper && styles.disabled]}>
            <Ionicons name="add" size={20} color={colors.primaryText} style={styles.icon} />
          </Pressable>
          <Text style={styles.muted}>{line.mode === 'cake' ? 'kg' : 'un.'}</Text>
        </View>
        <Text style={styles.subtotal}>{line.amount === 0 ? 'A definir' : `${line.mode === 'whole-weight' ? '≈ ' : ''}${formatPrice(lineSubtotal(line))}`}</Text>
      </View>
      {quantityError && <Text accessibilityLiveRegion="polite" style={styles.error}>{quantityError}</Text>}
    </>}
    {!modeChanged && product && product.fillings.length > 0 && <Pressable accessibilityRole="button"
      onPress={() => {
        setFillingError(null);
        setFillingDraft([...new Set(line.fillings)].filter((name) =>
          product.fillings.some((filling) => filling.name === name && filling.priceCents > 0)));
      }} style={styles.clear}>
      <Text style={styles.secondaryText}>Alterar recheios</Text>
    </Pressable>}
    {unavailable ? <Text accessibilityLiveRegion="polite" style={styles.error}>{modeChanged
      ? 'O modo de venda mudou. Remova e adicione o produto novamente.'
      : 'Produto ou recheio indisponível.'}</Text> : warnings.map((warning) => (
      <Text key={warning} accessibilityLiveRegion="polite" style={styles.error}>{warning}</Text>
    ))}
    {!modeChanged && fillingDraft && product && <DismissibleModal onClose={() => setFillingDraft(null)}>
        <View style={[styles.confirmCard, styles.fillingDialog]} accessibilityViewIsModal>
          <Text style={styles.sectionTitle}>Alterar recheios</Text>
          <Text style={styles.label}>{line.name}</Text>
          <Text style={styles.muted}>{maximumFillings === 1 ? 'Escolha um recheio.' :
            `Escolha de ${minimumFillings} a ${Math.min(maximumFillings, product.fillings.length)} recheios. O maior preço por kg será aplicado.`}</Text>
          <ScrollView style={styles.fillingList} contentContainerStyle={styles.choices}>
            {product.fillings.map((filling) => {
              const active = fillingDraft.includes(filling.name);
              const disabled = filling.priceCents <= 0 ||
                (maximumFillings > 1 && fillingDraft.length >= maximumFillings && !active);
              return <Pressable key={filling.name} accessibilityRole={maximumFillings === 1 ? 'radio' : 'checkbox'}
                accessibilityState={{ checked: active, disabled }} disabled={disabled}
                onPress={() => selectFilling(filling.name)} style={[styles.chip, active && styles.selected, disabled && styles.disabled]}>
                <Text style={[styles.chipText, active && styles.selectedText]}>{filling.name}</Text>
              </Pressable>;
            })}
          </ScrollView>
          {fillingError && <Text accessibilityLiveRegion="polite" style={styles.error}>{fillingError}</Text>}
          <View style={styles.confirmActions}>
            <Pressable accessibilityRole="button" onPress={() => setFillingDraft(null)} style={styles.secondary}>
              <Text style={styles.secondaryText}>Cancelar</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={draftPrice === null} onPress={saveFillings}
              style={[styles.primary, draftPrice === null && styles.disabled]}>
              <Text style={styles.primaryText}>Salvar recheios</Text>
            </Pressable>
          </View>
        </View>
    </DismissibleModal>}
  </View>;
}

function QuantityInput({ line, minimum, onChange, error, onError }: {
  line: QuoteLine; minimum: number; onChange: (amount: number) => void; error: string | null; onError: (error: string | null) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles(colors);
  const stored = quoteAmountInput(line.mode, line.amount);
  const [value, setValue] = useState(stored);
  function commit() {
    if (!value.trim() && line.amount === 0) {
      setValue('');
      onError(null);
      return;
    }
    if (line.mode === 'pieces' && /^\d+$/.test(value.trim()) && Number(value) < minimum) {
      setValue(stored);
      onError(`Informe pelo menos ${minimum.toLocaleString('pt-BR')} unidades para atingir o pedido mínimo.`);
      return;
    }
    const amount = parseQuoteAmount(line.mode, value);
    if (amount !== null) {
      onError(null);
      setValue(quoteAmountInput(line.mode, amount));
      onChange(amount);
    } else {
      setValue(stored);
      onError(quoteAmountError(line.mode));
    }
  }
  return <TextInput accessibilityLabel={`Quantidade de ${line.name}`} value={value} placeholder="—" placeholderTextColor={colors.textMuted}
    onChangeText={(text) => { setValue(text); onError(null); }}
    onBlur={commit} onSubmitEditing={commit} keyboardType={line.mode === 'cake' ? 'decimal-pad' : 'number-pad'}
    style={[styles.quantity, error && styles.inputError]} selectTextOnFocus />;
}

const useStyles = (colors: ThemeColors) => useMemo(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: 16, paddingBottom: 32 },
  content: { width: '100%', maxWidth: 1120, alignSelf: 'center', gap: 16 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  headingCopy: { flex: 1, minWidth: 120, gap: 4 },
  title: { fontSize: 28, fontWeight: '700', color: colors.text },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  quoteTitle: { fontSize: 22, fontWeight: '700', color: colors.text },
  lineTitle: { fontSize: 16, fontWeight: '600', color: colors.text },
  label: { fontSize: 14, fontWeight: '600', color: colors.text },
  body: { fontSize: 14, color: colors.text },
  muted: { color: colors.textMuted, lineHeight: 20, fontSize: 13 },
  error: { color: colors.dangerText, fontSize: 13, lineHeight: 20 },
  columns: { gap: 16 },
  columnsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  column: { flexShrink: 0, minWidth: 0, gap: 16 },
  columnWide: { flex: 1 },
  panel: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 12, padding: 16, gap: 12 },
  field: { gap: 8 },
  input: { color: colors.text, backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1, borderRadius: 8, minHeight: 44, padding: 12, fontSize: 16 },
  inputError: { borderColor: colors.dangerText },
  inputPlaceholder: { color: colors.textMuted },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  timeTrigger: { cursor: 'auto' },
  inputWithAction: { flex: 1, minWidth: 0 },
  // React Native Web supports CSS cursor values beyond the native cursor type.
  textInputCursor: Platform.OS === 'web' ? { cursor: 'text' as ViewStyle['cursor'] } : {},
  pickerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt, borderRadius: 8 },
  pickerIcon: { lineHeight: 24 },
  choices: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { borderRadius: 8, minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.surfaceAlt },
  chipText: { color: colors.primaryText, fontSize: 14, fontWeight: '600' },
  selected: { backgroundColor: colors.primaryFill },
  selectedText: { color: colors.onPrimary },
  slider: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  sliderStep: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  sliderOuter: { paddingHorizontal: 12, paddingVertical: 12 },
  sliderTrack: { height: 16, width: '100%', backgroundColor: colors.surfaceAlt, borderRadius: 8, justifyContent: 'center' },
  sliderFilled: { height: 16, borderRadius: 8, backgroundColor: colors.primaryFill },
  sliderThumb: { position: 'absolute', marginLeft: -12, width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.primaryFill, backgroundColor: colors.surface },
  sliderLabel: { fontSize: 10, color: colors.textMuted, textAlign: 'center' },
  sliderActive: { color: colors.primaryText, fontWeight: '700' },
  target: { padding: 12, borderRadius: 8, backgroundColor: colors.surfaceAlt, gap: 8 },
  targetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  targetValue: { color: colors.primaryText, fontSize: 18, fontWeight: '700' },
  targetTrack: { height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.surface },
  targetFill: { height: '100%', borderRadius: 4, backgroundColor: colors.primaryFill },
  preview: { padding: 12, gap: 8, borderColor: colors.border, borderWidth: 1, borderRadius: 8, backgroundColor: colors.background },
  quoteGroup: { borderTopWidth: 1, borderColor: colors.border, paddingTop: 12, gap: 16 },
  quoteGroupLabel: { fontSize: 18, fontWeight: '700', color: colors.primaryText },
  line: { gap: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  quantity: { width: 64, minHeight: 44, padding: 8, textAlign: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: 8, color: colors.text, backgroundColor: colors.background, fontSize: 16 },
  subtotal: { color: colors.primaryText, fontSize: 16, fontWeight: '700' },
  iconButton: { width: 44, height: 44, borderRadius: 8, backgroundColor: colors.surfaceAlt, justifyContent: 'center', alignItems: 'center' },
  primary: { backgroundColor: colors.primaryFill, borderRadius: 8, padding: 12, minHeight: 44, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
  primaryText: { color: colors.onPrimary, fontWeight: '700', fontSize: 14 },
  secondary: { backgroundColor: colors.surfaceAlt, borderRadius: 8, padding: 12, minHeight: 44, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
  secondaryText: { color: colors.primaryText, fontWeight: '600', fontSize: 14 },
  smallButton: { backgroundColor: colors.surface, padding: 8, borderRadius: 8, minHeight: 44, justifyContent: 'center' },
  danger: { borderRadius: 8, padding: 12, minHeight: 44, justifyContent: 'center', backgroundColor: colors.destructiveFill },
  dangerText: { color: colors.onDestructive, fontWeight: '700' },
  confirmCard: { width: '100%', maxWidth: 400, gap: 12, padding: 16, borderRadius: 12, backgroundColor: colors.surface },
  confirmActions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8 },
  fillingDialog: { maxWidth: 480, maxHeight: '90%' },
  fillingList: { flexGrow: 0, flexShrink: 1 },
  disabled: { opacity: 0.45 },
  icon: { lineHeight: 20 },
  emptyIcon: { lineHeight: 40 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 24, gap: 8 },
  clear: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  clearQuote: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  clearQuoteText: { color: colors.dangerText, fontSize: 14, fontWeight: '600' },
  footer: { backgroundColor: colors.surface, borderColor: colors.border, borderTopWidth: 1, paddingVertical: 4, paddingHorizontal: 12 },
  footerInner: { width: '100%', maxWidth: 1120, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8 },
  footerCopy: { flex: 1, minWidth: 0 },
  footerButton: { paddingHorizontal: 8, paddingVertical: 4, flexShrink: 1 },
  total: { color: colors.primaryText, fontSize: 20, fontWeight: '700' },
  loader: { flex: 1 },
}), [colors]);
