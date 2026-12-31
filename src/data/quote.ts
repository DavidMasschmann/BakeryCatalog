import { DEFAULT_MINIMUM_QUANTITY, type Category } from './categories';
import { newId } from './id';
import { formatPrice } from './money';
import type { Product } from './types';

export type QuoteMode = 'cake' | 'pieces' | 'whole-weight';
export type Appetite = 1 | 2 | 3 | 4 | 5;
export type QuoteEvent = {
  guests: string;
  date: string;
  service: 'pickup' | 'delivery' | null;
  location: string;
  time: string;
  otherFood: boolean | null;
  recentMeal: boolean | null;
  appetite: Appetite;
};
export type QuoteLine = {
  id: string;
  productId: string;
  name: string;
  mode: QuoteMode;
  fillings: string[];
  /** Grams for cakes, whole units otherwise; zero means quantity still to be defined. */
  amount: number;
  unitPriceCents: number;
  estimatedWeightGrams?: number;
};
export type QuoteDraft = { version: 1; event: QuoteEvent; lines: QuoteLine[] };

export const CAKE_MIN_GRAMS = 1500;
export const CAKE_MAX_GRAMS = 5000;
export const CAKE_STEP_GRAMS = 100;
export const PIECE_STEP = 5;
export const MAX_QUOTE_UNITS = 1000000;
export const MAX_EVENT_GUESTS = 10000;
export const MAX_EVENT_LOCATION_LENGTH = 300;

export function formatEventDate(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
}

export function formatEventTime(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  return [digits.slice(0, 2), digits.slice(2)].filter(Boolean).join(':');
}

export function eventTimeParts(value: string): { hour: number; minute: number } | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return match ? { hour: Number(match[1]), minute: Number(match[2]) } : null;
}

export function eventDateParts(value: string): { day: number; month: number; year: number } | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) return null;
  const [, dayText, monthText, yearText] = match;
  const [day, month, year] = [Number(dayText), Number(monthText), Number(yearText)];
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1]
    ? { day, month, year } : null;
}

export type EventFieldErrors = Partial<Record<'guests' | 'date' | 'time' | 'location', string>>;

/** Event details are optional, but a supplied value must be valid. */
export function validateQuoteEvent(event: QuoteEvent): EventFieldErrors {
  const errors: EventFieldErrors = {};
  if (event.guests && (!/^\d+$/.test(event.guests) || Number(event.guests) < 1 || Number(event.guests) > MAX_EVENT_GUESTS)) {
    errors.guests = 'Informe um número inteiro de convidados entre 1 e 10.000.';
  }
  if (event.date) {
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(event.date)) {
      errors.date = 'Informe a data completa no formato DD/MM/AAAA.';
    } else if (!eventDateParts(event.date)) errors.date = 'Informe uma data válida.';
  }
  if (event.service === 'delivery') {
    if (event.time && !eventTimeParts(event.time)) {
      errors.time = 'Informe um horário válido entre 00:00 e 23:59.';
    }
    if (event.location.trim().length > MAX_EVENT_LOCATION_LENGTH) {
      errors.location = `Informe um local com até ${MAX_EVENT_LOCATION_LENGTH} caracteres.`;
    }
  }
  return errors;
}

export function emptyQuote(): QuoteDraft {
  return {
    version: 1,
    event: { guests: '', date: '', service: null, location: '', time: '', otherFood: null, recentMeal: null, appetite: 3 },
    lines: [],
  };
}

export function quoteMode(product: Product): QuoteMode | null {
  if (product.category === 'bolos') return quoteEstimatedWeight(product) ? 'whole-weight' : 'cake';
  if (product.category === 'doces' || product.category === 'salgados') return 'pieces';
  return null;
}

/** Older catalog exports may predate the explicit whole-item weight field. */
export function quoteEstimatedWeight(product: Product): number | undefined {
  if (product.category !== 'bolos') return undefined;
  return product.estimatedWeightGrams ??
    (/^tortas?\s+frias?\b/i.test(product.name.trim()) ? 1500 : undefined);
}

export function roundedPieces(amount: number): number {
  return Math.ceil(amount / PIECE_STEP) * PIECE_STEP;
}

export function productMinimum(product: Product): number {
  return roundedPieces(product.minimumQuantity ?? DEFAULT_MINIMUM_QUANTITY);
}

/** The order minimum applies to the product across all of its fillings. */
export function remainingPieceMinimum(product: Product, lines: readonly QuoteLine[], excludedLineId?: string): number {
  const accounted = lines.reduce((sum, line) => {
    if (line.id === excludedLineId || line.productId !== product.id || line.mode !== 'pieces' ||
      !validQuoteAmount('pieces', line.amount) || resolveQuoteLine(line, product).unavailable) return sum;
    return sum + line.amount;
  }, 0);
  return Math.max(PIECE_STEP, productMinimum(product) - accounted);
}

export function validQuoteAmount(mode: QuoteMode, amount: number): boolean {
  if (!Number.isSafeInteger(amount) || amount <= 0) return false;
  if (mode === 'cake') return amount >= CAKE_MIN_GRAMS && amount <= CAKE_MAX_GRAMS && amount % CAKE_STEP_GRAMS === 0;
  return amount <= MAX_QUOTE_UNITS && (mode !== 'pieces' || amount % PIECE_STEP === 0);
}

export function parseQuoteAmount(mode: QuoteMode, value: string): number | null {
  const normalized = value.trim().replace(',', '.');
  const pattern = mode === 'cake' ? /^\d+(\.\d)?$/ : /^\d+$/;
  if (!pattern.test(normalized)) return null;
  const amount = mode === 'cake' ? Math.round(Number(normalized) * 1000) : Number(normalized);
  return validQuoteAmount(mode, amount) ? amount : null;
}

export function quoteAmountInput(mode: QuoteMode, amount: number): string {
  if (!amount) return '';
  return mode === 'cake' ? String(amount / 1000).replace('.', ',') : String(amount);
}

export function quoteAmountError(mode: QuoteMode): string {
  if (mode === 'cake') return 'Informe de 1,5 a 5 kg, em passos de 100 g.';
  return mode === 'pieces' ? 'Informe de 5 a 1.000.000 unidades, em múltiplos de cinco.'
    : 'Informe uma quantidade inteira de 1 a 1.000.000 unidades.';
}

export function fillingPrice(product: Product, names: readonly string[]): number | null {
  if (!names.length) return product.fillings.length ? null : product.priceCents;
  const prices = names.map((name) => product.fillings.find((filling) => filling.name === name)?.priceCents);
  if (prices.some((price) => price === undefined)) return null;
  return Math.max(...prices as number[]);
}

export function makeQuoteLine(product: Product, fillings: string[], amount?: number): QuoteLine | null {
  const mode = quoteMode(product);
  if (mode !== 'cake' && fillings.length > 1) return null;
  const unitPriceCents = fillingPrice(product, fillings);
  if (!mode || unitPriceCents == null || unitPriceCents <= 0) return null;
  if (amount !== undefined && amount !== 0 && !validQuoteAmount(mode, amount)) return null;
  return {
    id: newId(), productId: product.id, name: product.name, mode,
    fillings: [...fillings],
    amount: amount ?? (mode === 'cake' ? CAKE_MIN_GRAMS : mode === 'pieces' ? productMinimum(product) : 1),
    unitPriceCents,
    ...(mode === 'whole-weight' ? { estimatedWeightGrams: quoteEstimatedWeight(product) } : {}),
  };
}

function sameQuoteSelection(line: QuoteLine, selection: QuoteLine): boolean {
  return line.productId === selection.productId && line.mode === selection.mode &&
    line.fillings.length === selection.fillings.length &&
    selection.fillings.every((name) => line.fillings.includes(name));
}

export function matchingQuoteLine(lines: readonly QuoteLine[], addition: QuoteLine): QuoteLine | undefined {
  return lines.find((line) => (addition.mode !== 'cake' || line.amount === 0) && sameQuoteSelection(line, addition));
}

/** A blank quantity adds a new selection; an existing selection requires an explicit amount. */
export function addQuoteSelection(lines: readonly QuoteLine[], product: Product, fillings: string[], amount: number): QuoteLine[] | null {
  const addition = makeQuoteLine(product, fillings, amount);
  if (!addition) return null;
  if (addition.mode === 'pieces' && amount > 0 && amount < remainingPieceMinimum(product, lines)) return null;
  const minimumFillings = Math.min(addition.mode === 'cake' ? 2 : 1, product.fillings.length);
  const maximumFillings = addition.mode === 'cake' ? 3 : 1;
  if (fillings.length < minimumFillings || fillings.length > maximumFillings || new Set(fillings).size !== fillings.length) return null;
  const same = matchingQuoteLine(lines, addition);
  if (!same) return [...lines, addition];
  if (amount === 0 || !validQuoteAmount(addition.mode, same.amount + amount)) return null;
  return lines.map((line) => line.id === same.id ? { ...line, amount: line.amount + amount } : line);
}

export function editQuoteFillings(
  lines: readonly QuoteLine[], product: Product, lineId: string, fillings: string[],
): QuoteLine[] | null {
  const original = lines.find((line) => line.id === lineId && line.productId === product.id);
  if (!original || quoteMode(product) !== original.mode) return null;
  const minimum = Math.min(original.mode === 'cake' ? 2 : 1, product.fillings.length);
  const maximum = original.mode === 'cake' ? 3 : 1;
  if (fillings.length < minimum || fillings.length > maximum || new Set(fillings).size !== fillings.length ||
    !fillings.every((name) => product.fillings.some((filling) => filling.name === name && filling.priceCents > 0))) return null;
  const price = fillingPrice(product, fillings);
  if (price === null || price <= 0) return null;
  const edited = { ...original, fillings: [...fillings], unitPriceCents: price };
  // Each sweet cake is a separate physical item with its own weight limit.
  if (edited.mode === 'cake') return lines.map((line) => line.id === lineId ? edited : line);

  const duplicates = lines.filter((line) => line.id !== lineId && sameQuoteSelection(line, edited));
  const amount = duplicates.reduce((sum, line) => sum + line.amount, edited.amount);
  if (duplicates.length && amount !== 0 && !validQuoteAmount(edited.mode, amount)) return null;
  const duplicateIds = new Set(duplicates.map((line) => line.id));
  return lines.filter((line) => !duplicateIds.has(line.id))
    .map((line) => line.id === lineId ? { ...edited, amount } : line);
}

export function lineSubtotal(line: QuoteLine): number {
  const numerator = line.mode === 'whole-weight' ? line.amount * (line.estimatedWeightGrams ?? 0) : line.amount;
  const divisor = line.mode === 'pieces' ? 100 : 1000;
  return Math.round(line.unitPriceCents * numerator / divisor);
}

export function quantityLabel(line: QuoteLine): string {
  if (line.amount === 0) return 'A definir';
  if (line.mode === 'pieces') return `${line.amount} un.`;
  if (line.mode === 'cake') return `${(line.amount / 1000).toLocaleString('pt-BR')} kg`;
  return `${line.amount} un. (≈ ${((line.estimatedWeightGrams ?? 0) / 1000).toLocaleString('pt-BR')} kg cada)`;
}

export function resolveQuoteLine(line: QuoteLine, product: Product | undefined) {
  if (!product || quoteMode(product) !== line.mode) return { line, unavailable: true, changed: false };
  const price = fillingPrice(product, line.fillings);
  if (price == null || price <= 0) return { line, unavailable: true, changed: false };
  const next = {
    ...line,
    name: product.name,
    unitPriceCents: price,
    estimatedWeightGrams: line.mode === 'whole-weight' ? quoteEstimatedWeight(product) : undefined,
  };
  return {
    line: next, unavailable: false,
    changed: price !== line.unitPriceCents || next.name !== line.name || next.estimatedWeightGrams !== line.estimatedWeightGrams,
  };
}

export function quoteLineIssues(lines: readonly QuoteLine[], products: readonly Product[]) {
  const issues: { lineId: string; message: string }[] = [];
  const byId = new Map(products.map((product) => [product.id, product]));
  const totals = new Map<string, { amount: number; lastLineId: string }>();
  for (const line of lines) {
    const addIssue = (message: string) => issues.push({ lineId: line.id, message: `${line.name}: ${message}` });
    const product = byId.get(line.productId);
    if (resolveQuoteLine(line, product).unavailable || !product) {
      addIssue('produto ou recheio indisponível.');
      continue;
    }
    const validAmount = validQuoteAmount(line.mode, line.amount);
    if (line.amount === 0) addIssue('defina a quantidade.');
    if (line.mode === 'cake') {
      if (line.amount !== 0 && !validAmount) {
        addIssue('escolha entre 1,5 e 5 kg por bolo, em passos de 100 g.');
      }
      const minimum = Math.min(2, product.fillings.length);
      if (line.fillings.length < minimum || line.fillings.length > 3) {
        addIssue(`escolha de ${minimum} a 3 recheios disponíveis.`);
      }
    } else if (line.mode === 'pieces') {
      if (line.amount !== 0 && !validAmount) addIssue(quoteAmountError(line.mode));
      totals.set(line.productId, { amount: (totals.get(line.productId)?.amount ?? 0) + line.amount, lastLineId: line.id });
    } else if (line.amount !== 0 && !validAmount) {
      addIssue('escolha uma quantidade inteira.');
    }
    if (line.mode !== 'cake' && line.fillings.length > 1) addIssue('escolha um recheio por item.');
    if (new Set(line.fillings).size !== line.fillings.length) addIssue('recheios repetidos.');
  }
  for (const [id, { amount, lastLineId }] of totals) {
    const product = byId.get(id)!;
    const minimum = productMinimum(product);
    if (amount < minimum) {
      issues.push({ lineId: lastLineId, message: `${product.name}: mínimo de ${minimum} unidades, somando os recheios.` });
    }
  }
  return issues;
}

export function validateQuoteLines(lines: readonly QuoteLine[], products: readonly Product[]): string[] {
  return [...new Set(quoteLineIssues(lines, products).map(({ message }) => message))];
}

/** Context rows: both, one/unknown, neither. Values are sweets and savory pieces per guest. */
const servingRates = [
  [[4, 6], [5, 8], [7, 10], [8, 13], [10, 15]],
  [[5, 7], [6, 9], [8, 11], [9, 14], [10, 16]],
  [[6, 8], [7, 10], [9, 12], [10, 15], [11, 17]],
] as const;

export function suggestedQuantities(event: QuoteEvent): { cakeGrams: number; doces: number; salgados: number } | null {
  const guests = Number(event.guests);
  if (!/^\d+$/.test(event.guests) || !Number.isSafeInteger(guests) || guests < 1 || guests > MAX_EVENT_GUESTS) return null;
  const row = event.otherFood === null || event.recentMeal === null ? 1 :
    event.otherFood && event.recentMeal ? 0 : event.otherFood || event.recentMeal ? 1 : 2;
  const [sweets, savory] = servingRates[row][event.appetite - 1];
  return {
    cakeGrams: Math.max(CAKE_MIN_GRAMS, guests * 100),
    doces: roundedPieces(guests * sweets),
    salgados: roundedPieces(guests * savory),
  };
}

export function splitCakeWeight(totalGrams: number, minimumCount = 1): number[] {
  const steps = Math.ceil(Math.max(CAKE_MIN_GRAMS, totalGrams) / CAKE_STEP_GRAMS);
  const count = Math.max(minimumCount, Math.ceil(steps * CAKE_STEP_GRAMS / CAKE_MAX_GRAMS));
  const totalSteps = Math.max(steps, count * CAKE_MIN_GRAMS / CAKE_STEP_GRAMS);
  const base = Math.floor(totalSteps / count);
  const remainder = totalSteps % count;
  return Array.from({ length: count }, (_, i) => (base + (i >= count - remainder ? 1 : 0)) * CAKE_STEP_GRAMS);
}

/** Keeps the customer's selected products/flavors and returns a preview allocation. */
export function distributePieces(lines: readonly QuoteLine[], products: readonly Product[], category: Category, target: number): QuoteLine[] {
  const byId = new Map(products.filter((product) => product.category === category).map((product) => [product.id, product]));
  const groups = new Map<string, QuoteLine[]>();
  for (const line of lines) {
    if (line.mode !== 'pieces' || !byId.has(line.productId)) continue;
    const group = groups.get(line.productId) ?? [];
    groups.set(line.productId, [...group, line]);
  }
  if (!groups.size) return [...lines];
  const entries = [...groups.entries()].map(([id, group]) => ({
    group, steps: Math.max(productMinimum(byId.get(id)!) / PIECE_STEP, group.length),
  }));
  const extra = Math.max(0, roundedPieces(target) / PIECE_STEP - entries.reduce((sum, entry) => sum + entry.steps, 0));
  const each = Math.floor(extra / entries.length);
  const quantities = new Map<string, number>();
  entries.forEach(({ group, steps }, index) => {
    const groupSteps = steps + each + (index < extra % entries.length ? 1 : 0);
    group.forEach((line, i) => quantities.set(line.id,
      (Math.floor(groupSteps / group.length) + (i < groupSteps % group.length ? 1 : 0)) * PIECE_STEP));
  });
  return lines.map((line) => quantities.has(line.id) ? { ...line, amount: quantities.get(line.id)! } : line);
}

export function distributeCakes(lines: readonly QuoteLine[], targetGrams: number): QuoteLine[] {
  const cakes = lines.filter((line) => line.mode === 'cake');
  if (!cakes.length) return [...lines];
  const weights = splitCakeWeight(targetGrams, cakes.length);
  const replacements = weights.map((amount, i) => ({
    ...cakes[i % cakes.length],
    id: i < cakes.length ? cakes[i].id : newId(),
    amount,
  }));
  return [...lines.filter((line) => line.mode !== 'cake'), ...replacements];
}

export function quoteMessage(draft: QuoteDraft): string {
  const { event, lines } = draft;
  const missing = 'A definir';
  return [
    '*Orçamento de evento*',
    `Convidados: ${event.guests.trim() || missing}`,
    `Data: ${event.date.trim() || missing}`,
    `Retirada/entrega: ${event.service === 'delivery' ? 'Entrega' : event.service === 'pickup' ? 'Retirada' : missing}`,
    ...(event.service === 'delivery' ? [`Local: ${event.location.trim() || missing}`, `Horário: ${event.time.trim() || missing}`] : []),
    '',
    ...lines.map((line) => [
      `- ${line.name}${line.fillings.length ? ` — ${line.fillings.join(', ')}` : ''}`,
      `  ${quantityLabel(line)} · ${line.mode === 'whole-weight' ? '≈ ' : ''}${formatPrice(lineSubtotal(line))}`,
    ].join('\n')),
    '',
    `*Total estimado: ${formatPrice(lines.reduce((sum, line) => sum + lineSubtotal(line), 0))}*`,
    ...(lines.some((line) => line.mode === 'whole-weight') ? ['O peso e o preço da torta fria são aproximados.'] : []),
  ].join('\n');
}

export function quoteShareUrl(draft: QuoteDraft): string {
  return `https://wa.me/555181673006?text=${encodeURIComponent(quoteMessage(draft))}`;
}
