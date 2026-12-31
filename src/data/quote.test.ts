import { describe, expect, it } from '@jest/globals';
import {
  addQuoteSelection, distributeCakes, distributePieces, editQuoteFillings, emptyQuote, eventDateParts, fillingPrice, formatEventDate, formatEventTime, lineSubtotal, makeQuoteLine,
  parseQuoteAmount, quantityLabel, quoteAmountInput,
  quoteLineIssues, quoteMessage, quoteShareUrl, remainingPieceMinimum, resolveQuoteLine, splitCakeWeight, suggestedQuantities, validateQuoteEvent, validateQuoteLines,
} from './quote';
import { applyProductEdit, createProduct } from './catalog';
import { normalizeDocument, parseDocument, type Product } from './types';

const cake = createProduct({
  name: 'Bolo', category: 'bolos', description: '', priceCents: 5500, photos: [],
  fillings: [{ name: 'Coco', priceCents: 5500 }, { name: 'Morango', priceCents: 6500 }, { name: 'Marta Rocha', priceCents: 7000 }],
}, 'cake', 1);
const pizza = createProduct({
  name: 'Mini Pizza', category: 'salgados', description: '', priceCents: 15500, photos: [],
  fillings: [{ name: 'Frango', priceCents: 15500 }, { name: 'Calabresa', priceCents: 16000 }],
}, 'pizza', 1);
const torta = createProduct({
  name: 'Torta Fria', category: 'bolos', description: '', priceCents: 5500, photos: [],
  estimatedWeightGrams: 1500, fillings: [{ name: 'Frango', priceCents: 5500 }, { name: 'Palmito', priceCents: 6000 }],
}, 'torta', 1);

describe('event input formatting', () => {
  it('formats date and time digits while allowing partial edits and deletion', () => {
    expect(formatEventDate('20122026')).toBe('20/12/2026');
    expect(formatEventDate('20/12/202')).toBe('20/12/202');
    expect(formatEventDate('20/12/')).toBe('20/12');
    expect(formatEventDate('')).toBe('');
    expect(formatEventTime('1530')).toBe('15:30');
    expect(formatEventTime('15:3')).toBe('15:3');
    expect(formatEventTime('15:')).toBe('15');
    expect(formatEventTime('')).toBe('');
  });

  it('parses selected calendar dates with the same leap-year validation', () => {
    expect(eventDateParts('29/02/2028')).toEqual({ day: 29, month: 2, year: 2028 });
    expect(eventDateParts('29/02/2027')).toBeNull();
  });

  it('allows empty details but rejects incomplete or impossible dates and times', () => {
    const event = emptyQuote().event;
    expect(validateQuoteEvent(event)).toEqual({});
    for (const date of ['31/04/2027', '29/02/2027', '00/12/2027', '15/13/2027', '12/12/0000', '12/12/20']) {
      expect(validateQuoteEvent({ ...event, date }).date).toBeDefined();
    }
    expect(validateQuoteEvent({ ...event, date: '29/02/2028' })).toEqual({});
    for (const time of ['24:00', '12:60', '9:30', '15:']) {
      expect(validateQuoteEvent({ ...event, service: 'delivery', time }).time).toBeDefined();
    }
    for (const time of ['00:00', '23:59']) {
      expect(validateQuoteEvent({ ...event, service: 'delivery', time })).toEqual({});
    }
    expect(validateQuoteEvent({ ...event, service: 'pickup', time: '24:00' })).toEqual({});
  });

  it('validates guest counts and delivery address length', () => {
    const event = emptyQuote().event;
    for (const guests of ['0', '-1', '1.5', '10001', '1e3']) {
      expect(validateQuoteEvent({ ...event, guests }).guests).toBeDefined();
    }
    expect(validateQuoteEvent({ ...event, guests: '10000' })).toEqual({});
    expect(validateQuoteEvent({ ...event, service: 'delivery', location: 'a'.repeat(301) }).location).toBeDefined();
  });
});

describe('quote pricing', () => {
  it('adds pending selections once and combines quantities for identical fillings', () => {
    const pending = addQuoteSelection([], pizza, ['Frango'], 0)!;
    expect(pending).toHaveLength(1);
    expect(addQuoteSelection(pending, pizza, ['Frango'], 0)).toBeNull();
    const defined = addQuoteSelection(pending, pizza, ['Frango'], 50)!;
    expect(defined[0]).toMatchObject({ id: pending[0].id, amount: 50 });
    expect(addQuoteSelection(defined, pizza, ['Frango'], 25)![0].amount).toBe(75);
    expect(addQuoteSelection(defined, pizza, ['Calabresa'], 0)).toHaveLength(2);
    expect(addQuoteSelection(defined, pizza, ['Frango'], 6)).toBeNull();
    expect(addQuoteSelection([], torta, ['Frango', 'Palmito'], 1)).toBeNull();
  });

  it('resolves a pending cake and adds subsequent cakes as separate items', () => {
    const pending = addQuoteSelection([], cake, ['Coco', 'Morango'], 0)!;
    const defined = addQuoteSelection(pending, cake, ['Morango', 'Coco'], 2500)!;
    expect(defined[0]).toMatchObject({ id: pending[0].id, amount: 2500 });
    expect(addQuoteSelection(defined, cake, ['Coco', 'Morango'], 2500)).toHaveLength(2);
    expect(addQuoteSelection([], cake, ['Coco'], 2500)).toBeNull();
  });

  it('requires enough pieces to reach the product minimum across fillings', () => {
    const chicken = makeQuoteLine(pizza, ['Frango'], 25)!;
    expect(addQuoteSelection([], pizza, ['Frango'], 45)).toBeNull();
    expect(addQuoteSelection([chicken], pizza, ['Calabresa'], 20)).toBeNull();
    expect(addQuoteSelection([chicken], pizza, ['Calabresa'], 25)).toHaveLength(2);
    expect(remainingPieceMinimum(pizza, [chicken], chicken.id)).toBe(50);
  });

  it('merges quantities when changed fillings match another line but keeps individual cakes', () => {
    const chicken = makeQuoteLine(pizza, ['Frango'], 30)!;
    const sausage = makeQuoteLine(pizza, ['Calabresa'], 25)!;
    expect(editQuoteFillings([chicken, sausage], pizza, chicken.id, ['Calabresa']))
      .toEqual([{ ...sausage, id: chicken.id, amount: 55 }]);
    const tooMany = { ...sausage, amount: 1_000_000 };
    expect(editQuoteFillings([chicken, tooMany], pizza, chicken.id, ['Calabresa'])).toBeNull();
    const first = makeQuoteLine(cake, ['Coco', 'Morango'], 2500)!;
    const second = makeQuoteLine(cake, ['Coco', 'Marta Rocha'], 3000)!;
    expect(editQuoteFillings([first, second], cake, second.id, first.fillings)?.map((line) => line.amount)).toEqual([2500, 3000]);
  });
  it('keeps quantities pending until defined and distributes pending items', () => {
    const pending = makeQuoteLine(pizza, ['Frango'], 0)!;
    expect(quantityLabel(pending)).toBe('A definir');
    expect(lineSubtotal(pending)).toBe(0);
    expect(validateQuoteLines([pending], [pizza])).toContain('Mini Pizza: defina a quantidade.');
    const distributed = distributePieces([pending], [pizza], 'salgados', 100);
    expect(distributed[0].amount).toBe(100);
    expect(validateQuoteLines(distributed, [pizza])).toEqual([]);
    const pendingCake = makeQuoteLine(cake, ['Coco', 'Morango'], 0)!;
    expect(distributeCakes([pendingCake], 2500)[0].amount).toBe(2500);
  });

  it('validates typed quantities and formats cake weights', () => {
    expect(parseQuoteAmount('pieces', '55')).toBe(55);
    expect(parseQuoteAmount('pieces', '51')).toBeNull();
    expect(parseQuoteAmount('pieces', '50.0')).toBeNull();
    expect(parseQuoteAmount('cake', '2,5')).toBe(2500);
    expect(parseQuoteAmount('cake', '1,4')).toBeNull();
    expect(parseQuoteAmount('whole-weight', '2')).toBe(2);
    expect(parseQuoteAmount('whole-weight', '')).toBeNull();
    expect(quoteAmountInput('cake', 2500)).toBe('2,5');
    expect(quoteAmountInput('pieces', 0)).toBe('');
  });
  it('requires a single filling on Torta Fria, including legacy catalogs without estimated weight', () => {
    const legacy = { ...torta, estimatedWeightGrams: undefined };
    const line = makeQuoteLine(legacy, ['Palmito'])!;
    expect(line).toMatchObject({ mode: 'whole-weight', estimatedWeightGrams: 1500, fillings: ['Palmito'] });
    expect(lineSubtotal(line)).toBe(9000);
    expect(makeQuoteLine(legacy, ['Frango', 'Palmito'])).toBeNull();
    expect(makeQuoteLine(legacy, [])).toBeNull();
    expect(validateQuoteLines([{ ...line, fillings: ['Frango', 'Palmito'] }], [legacy])).not.toEqual([]);
  });
  it('prices a cake by its most expensive selected filling, including three fillings', () => {
    const line = makeQuoteLine(cake, ['Coco', 'Morango'], 2500)!;
    expect(lineSubtotal(line)).toBe(16250);
    expect(fillingPrice(cake, ['Coco', 'Morango', 'Marta Rocha'])).toBe(7000);
    expect(validateQuoteLines([line], [cake])).toEqual([]);
    expect(validateQuoteLines([makeQuoteLine(cake, ['Coco'], 2500)!], [cake])).not.toEqual([]);
  });

  it('rounds peso per kg and per hundred to minor units', () => {
    expect(lineSubtotal(makeQuoteLine(pizza, ['Frango'], 55)!)).toBe(8525);
    expect(lineSubtotal(makeQuoteLine(torta, ['Palmito'], 1)!)).toBe(9000);
    expect(lineSubtotal(makeQuoteLine(torta, ['Frango'], 2)!)).toBe(16500);
  });

  it('preserves whole-item estimated weight through the catalog document and edits', () => {
    const restored = parseDocument(JSON.stringify(normalizeDocument([torta]))).products[0];
    expect(restored.estimatedWeightGrams).toBe(1500);
    const renamed = applyProductEdit(restored, { ...restored, name: 'Torta salgada' }, 2);
    expect(makeQuoteLine(renamed, ['Frango'])?.mode).toBe('whole-weight');
    const regularCake = applyProductEdit(renamed, { ...renamed, estimatedWeightGrams: undefined }, 3);
    expect(makeQuoteLine(regularCake, ['Frango', 'Palmito'])?.mode).toBe('cake');
  });

  it('aggregates fillings to the product minimum and enforces five-piece increments', () => {
    const chicken = makeQuoteLine(pizza, ['Frango'], 25)!;
    const sausage = makeQuoteLine(pizza, ['Calabresa'], 25)!;
    expect(validateQuoteLines([chicken, sausage], [pizza])).toEqual([]);
    expect(validateQuoteLines([chicken, { ...sausage, amount: 20 }], [pizza])).not.toEqual([]);
    expect(validateQuoteLines([{ ...chicken, amount: 51 }], [pizza])).not.toEqual([]);
  });

  it('attaches each warning to its line and reports a combined minimum once per product', () => {
    const pending = makeQuoteLine(pizza, ['Frango'], 0)!;
    const calabresa = makeQuoteLine(pizza, ['Calabresa'], 25)!;
    const otherPizza = { ...pizza, id: 'other-pizza' };
    const valid = makeQuoteLine(otherPizza, ['Frango'], 50)!;

    expect(quoteLineIssues([pending, calabresa, valid], [pizza, otherPizza])).toEqual([
      { lineId: pending.id, message: 'Mini Pizza: defina a quantidade.' },
      { lineId: calabresa.id, message: 'Mini Pizza: mínimo de 50 unidades, somando os recheios.' },
    ]);
  });

  it('resolves changed prices and unavailable flavors without making them free', () => {
    const line = makeQuoteLine(cake, ['Coco', 'Morango'], 2500)!;
    const changed = { ...cake, fillings: cake.fillings.map((f) => f.name === 'Morango' ? { ...f, priceCents: 8000 } : f) };
    expect(resolveQuoteLine(line, changed)).toMatchObject({ changed: true, unavailable: false, line: { unitPriceCents: 8000 } });
    expect(resolveQuoteLine(line, { ...cake, fillings: [cake.fillings[0]] }).unavailable).toBe(true);
  });
});

describe('event recommendations', () => {
  it('uses the edited serving table for every appetite and event context', () => {
    const tables = [
      [true, true, [[4, 6], [5, 8], [7, 10], [8, 13], [10, 15]]],
      [true, false, [[5, 7], [6, 9], [8, 11], [9, 14], [10, 16]]],
      [false, false, [[6, 8], [7, 10], [9, 12], [10, 15], [11, 17]]],
    ] as const;
    for (const [otherFood, recentMeal, rates] of tables) {
      rates.forEach(([sweets, savory], index) => {
        expect(suggestedQuantities({
          ...emptyQuote().event, guests: '30', otherFood, recentMeal,
          appetite: (index + 1) as 1 | 2 | 3 | 4 | 5,
        })).toEqual({ cakeGrams: 3000, doces: sweets * 30, salgados: savory * 30 });
      });
    }
  });

  it('balances cake suggestions in valid 100 g steps', () => {
    expect(splitCakeWeight(1000)).toEqual([1500]);
    expect(splitCakeWeight(5000)).toEqual([5000]);
    expect(splitCakeWeight(5100)).toEqual([2500, 2600]);
    expect(splitCakeWeight(10100)).toEqual([3300, 3400, 3400]);
    const manual = makeQuoteLine(torta, ['Frango'])!;
    expect(distributeCakes([manual], 5100)).toEqual([manual]);
    const lines = distributeCakes([makeQuoteLine(cake, ['Coco', 'Morango'])!, manual], 5100);
    expect(lines.filter((line) => line.mode === 'cake').map((line) => line.amount)).toEqual([2500, 2600]);
    expect(lines.find((line) => line.id === manual.id)).toEqual(manual);
  });

  it('distributes selected flavors and raises the target when product minimums require it', () => {
    const truffles: Product[] = Array.from({ length: 4 }, (_, index) => createProduct({
      name: `Trufa ${index}`, description: '', category: 'doces', priceCents: 13000, fillings: [], photos: [],
    }, `truffle-${index}`, 1));
    const lines = truffles.map((p) => makeQuoteLine(p, [])!);
    const result = distributePieces(lines, truffles, 'doces', 160);
    expect(result.map((line) => line.amount)).toEqual([50, 50, 50, 50]);
    expect(validateQuoteLines(result, truffles)).toEqual([]);
    const pizzas = [makeQuoteLine(pizza, ['Frango'], 25)!, makeQuoteLine(pizza, ['Calabresa'], 25)!];
    expect(distributePieces(pizzas, [pizza], 'salgados', 55).map((line) => line.amount)).toEqual([30, 25]);
  });

  it('formats incomplete quotes and approximate Torta Fria prices for WhatsApp', () => {
    const draft = { ...emptyQuote(), lines: [makeQuoteLine(torta, ['Frango'])!] };
    const text = quoteMessage(draft);
    expect(text).toContain('Convidados: A definir');
    expect(text).toContain('\n- Torta Fria — Frango\n');
    expect(text).toContain('≈ 1,5 kg cada');
    expect(text).toContain('82,50');
    expect(text).toContain('aproximados');
    expect(text).not.toContain('taxa');
    const url = new URL(quoteShareUrl(draft));
    expect(url.origin + url.pathname).toBe('https://wa.me/555181673006');
    expect(url.searchParams.get('text')).toBe(text);
  });
});
