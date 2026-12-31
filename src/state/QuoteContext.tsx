import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { emptyQuote, type QuoteDraft, type QuoteLine } from '../data/quote';

const storageKey = 'quote:active:v1';

function validLine(raw: unknown): raw is QuoteLine {
  if (!raw || typeof raw !== 'object') return false;
  const line = raw as QuoteLine;
  return typeof line.id === 'string' && typeof line.productId === 'string' && typeof line.name === 'string' &&
    ['cake', 'pieces', 'whole-weight'].includes(line.mode) && Array.isArray(line.fillings) &&
    line.fillings.every((name) => typeof name === 'string') &&
    Number.isSafeInteger(line.amount) && line.amount >= 0 && Number.isSafeInteger(line.unitPriceCents) &&
    line.unitPriceCents > 0 && (line.mode !== 'whole-weight' ||
      (Number.isSafeInteger(line.estimatedWeightGrams) && (line.estimatedWeightGrams ?? 0) > 0));
}

function parseDraft(raw: string | null): QuoteDraft {
  const fallback = emptyQuote();
  if (!raw) return fallback;
  try {
    const saved = JSON.parse(raw) as Partial<QuoteDraft>;
    if (saved.version !== 1 || !Array.isArray(saved.lines) || !saved.event) return fallback;
    const event = saved.event;
    return {
      version: 1,
      event: {
        guests: typeof event.guests === 'string' ? event.guests : '',
        date: typeof event.date === 'string' ? event.date : '',
        service: event.service === 'pickup' || event.service === 'delivery' ? event.service : null,
        location: typeof event.location === 'string' ? event.location : '',
        time: typeof event.time === 'string' ? event.time : '',
        otherFood: typeof event.otherFood === 'boolean' ? event.otherFood : null,
        recentMeal: typeof event.recentMeal === 'boolean' ? event.recentMeal : null,
        appetite: [1, 2, 3, 4, 5].includes(event.appetite) ? event.appetite : 3,
      },
      lines: saved.lines.filter(validLine),
    };
  } catch {
    return fallback;
  }
}

type QuoteContextValue = {
  draft: QuoteDraft;
  ready: boolean;
  setDraft: React.Dispatch<React.SetStateAction<QuoteDraft>>;
};
const QuoteContext = createContext<QuoteContextValue | null>(null);

export function QuoteProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState(emptyQuote);
  const [ready, setReady] = useState(false);
  const pendingWrite = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    let cancelled = false;
    void AsyncStorage.getItem(storageKey).then(parseDraft).catch(emptyQuote).then((saved) => {
      if (!cancelled) {
        setDraft(saved);
        setReady(true);
      }
    });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (!ready) return;
    const value = JSON.stringify(draft);
    pendingWrite.current = pendingWrite.current.catch(() => undefined)
      .then(() => AsyncStorage.setItem(storageKey, value)).catch(() => undefined);
  }, [draft, ready]);
  return <QuoteContext.Provider value={{ draft, ready, setDraft }}>{children}</QuoteContext.Provider>;
}

export function useQuote(): QuoteContextValue {
  const value = useContext(QuoteContext);
  if (!value) throw new Error('useQuote must be used inside QuoteProvider');
  return value;
}
