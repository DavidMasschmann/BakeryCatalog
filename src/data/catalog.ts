import { DEFAULT_MINIMUM_QUANTITY, requiresMinimumQuantity, type Category } from './categories';
import { Filling, PhotoRef, Product, type DbDocument, normalizeDocument, visibleProducts } from './types';

export type ProductInput = {
  name: string;
  description: string;
  priceCents: number;
  category?: Category | null;
  minimumQuantity?: number | null;
  estimatedWeightGrams?: number;
  sortOrder?: number;
  fillings: Filling[];
  photos: PhotoRef[];
};

export type ProductFieldErrors = {
  name?: string;
  price?: string;
  description?: string;
  fillings?: string;
  minimumQuantity?: string;
  estimatedWeightGrams?: string;
};

/** Field-level checks so the form can place each message beside its input. */
export function validateProductFields(input: ProductInput): ProductFieldErrors {
  const errors: ProductFieldErrors = {};

  const name = input.name.trim();
  if (!name) errors.name = 'Informe um nome para o produto.';
  else if (name.length > 80) errors.name = 'O nome deve ter no máximo 80 caracteres.';

  if (!Number.isInteger(input.priceCents) || input.priceCents < 0) {
    errors.price = 'Informe um preço válido.';
  }

  if (input.description.length > 600) {
    errors.description = 'A descrição deve ter no máximo 600 caracteres.';
  }
  if (input.minimumQuantity != null && (!Number.isSafeInteger(input.minimumQuantity) || input.minimumQuantity < 1)) {
    errors.minimumQuantity = 'Informe uma quantidade mínima inteira e positiva.';
  }
  if (input.estimatedWeightGrams !== undefined &&
      (input.category !== 'bolos' || !Number.isSafeInteger(input.estimatedWeightGrams) || input.estimatedWeightGrams < 1)) {
    errors.estimatedWeightGrams = 'Informe o peso estimado em gramas para um bolo vendido inteiro.';
  }

  const seen = new Set<string>();
  let fillingProblem: string | null = null;

  for (const filling of input.fillings) {
    const fillingName = filling.name.trim();
    if (!fillingName) {
      fillingProblem = 'Todo recheio precisa de um nome.';
      break;
    }
    if (fillingName.length > 80) {
      fillingProblem = 'O nome do recheio deve ter no máximo 80 caracteres.';
      break;
    }
    if (!Number.isInteger(filling.priceCents) || filling.priceCents < 0) {
      fillingProblem = 'Informe um preço válido para cada recheio.';
      break;
    }

    const key = fillingName.toLowerCase();
    if (seen.has(key)) {
      fillingProblem = 'Os nomes dos recheios não podem se repetir.';
      break;
    }
    seen.add(key);
  }

  if (fillingProblem) errors.fillings = fillingProblem;

  return errors;
}

/** Returns the first human-readable problem, or null when the input is saveable. */
export function validateProductInput(input: ProductInput): string | null {
  const errors = validateProductFields(input);
  return errors.name ?? errors.price ?? errors.description ?? errors.minimumQuantity ?? errors.estimatedWeightGrams ?? errors.fillings ?? null;
}

/** Trims, drops blanks and dedupes case-insensitively while keeping order. */
export function cleanFillings(values: Filling[]): Filling[] {
  const seen = new Set<string>();
  const result: Filling[] = [];

  for (const raw of values) {
    const name = raw.name.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      name,
      priceCents: Number.isFinite(raw.priceCents) ? Math.max(0, Math.round(raw.priceCents)) : 0,
    });
  }

  return result;
}

/** Keeps photo order and drops duplicate Drive file ids. */
export function cleanPhotos(values: PhotoRef[]): PhotoRef[] {
  const seen = new Set<string>();
  const result: PhotoRef[] = [];

  for (const photo of values) {
    if (!photo.fileId || seen.has(photo.fileId)) continue;
    seen.add(photo.fileId);
    result.push({ fileId: photo.fileId, mimeType: photo.mimeType });
  }

  return result;
}

export function createProduct(input: ProductInput, id: string, now: number): Product {
  return {
    id,
    name: input.name.trim(),
    description: input.description.trim(),
    priceCents: input.priceCents,
    category: input.category ?? null,
    ...(requiresMinimumQuantity(input.category) ? { minimumQuantity: input.minimumQuantity ?? DEFAULT_MINIMUM_QUANTITY } : {}),
    ...(input.category === 'bolos' && input.estimatedWeightGrams !== undefined
      ? { estimatedWeightGrams: input.estimatedWeightGrams } : {}),
    ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    fillings: cleanFillings(input.fillings),
    photos: cleanPhotos(input.photos),
    createdAt: now,
    updatedAt: now,
    deleted: false,
  };
}

export function applyProductEdit(product: Product, input: ProductInput, now: number): Product {
  const next = {
    ...product,
    name: input.name.trim(),
    description: input.description.trim(),
    priceCents: input.priceCents,
    category: input.category ?? null,
    minimumQuantity: requiresMinimumQuantity(input.category)
      ? input.minimumQuantity ?? product.minimumQuantity ?? DEFAULT_MINIMUM_QUANTITY : undefined,
    estimatedWeightGrams: input.category === 'bolos' ? input.estimatedWeightGrams : undefined,
    fillings: cleanFillings(input.fillings),
    photos: cleanPhotos(input.photos),
    updatedAt: now,
  };
  return next;
}

/** Moves one product in the visible catalog without changing the canonical ID sort. */
export function moveProduct(doc: DbDocument, id: string, to: number, now: number): DbDocument {
  const ordered = visibleProducts(doc);
  const from = ordered.findIndex((product) => product.id === id);
  if (from < 0 || !Number.isInteger(to) || to < 0 || to >= ordered.length || from === to) return doc;
  const [moved] = ordered.splice(from, 1);
  ordered.splice(to, 0, moved);
  const positions = new Map(ordered.map((product, index) => [product.id, index]));
  return normalizeDocument(doc.products.map((product) => {
    const sortOrder = positions.get(product.id);
    return sortOrder === undefined || sortOrder === product.sortOrder
      ? product : { ...product, sortOrder, updatedAt: Math.max(now, product.updatedAt + 1) };
  }));
}

export function tombstone(product: Product, now: number): Product {
  return { ...product, deleted: true, updatedAt: now };
}
