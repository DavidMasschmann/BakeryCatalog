import { strFromU8, unzipSync } from 'fflate';
import { validateProductInput } from '../data/catalog';
import { parseCategory } from '../data/categories';
import type { Filling } from '../data/types';
import { CURRENCY } from '../drive/config';
import type { CatalogExport, ExportedPhoto, ExportedProduct } from './catalogArchive';

export type ImportedCatalog = {
  catalog: CatalogExport;
  photos: ReadonlyMap<string, Blob>;
};

const maxFileBytes = 25 * 1024 * 1024;
const photoPath = /^photos\/photo-(?:[a-zA-Z0-9_-]+-)?[1-9]\d*\.(jpg|png|webp|gif|avif|heic|heif|bmp|tif|bin)$/;

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Arquivo de catálogo inválido.');
  }
  return value as Record<string, unknown>;
}

function price(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error('O arquivo contém um preço inválido.');
  }
  return value;
}

function readProduct(value: unknown): ExportedProduct {
  const item = object(value);
  if (typeof item.id !== 'string' || !/^[\w-]+$/.test(item.id) ||
      typeof item.name !== 'string' || typeof item.description !== 'string' ||
      !Array.isArray(item.fillings) || !Array.isArray(item.photos)) {
    throw new Error('O arquivo contém um produto inválido.');
  }
  const category = parseCategory(item.category);
  if (item.category != null && !category) throw new Error('O arquivo contém uma categoria inválida.');
  const fillings: Filling[] = item.fillings.map((value) => {
    const filling = object(value);
    if (typeof filling.name !== 'string') throw new Error('Recheio inválido.');
    return { name: filling.name, priceCents: price(filling.priceCents) };
  });
  const photos: ExportedPhoto[] = item.photos.map((value) => {
    const photo = object(value);
    if (typeof photo.path !== 'string' || !photoPath.test(photo.path) ||
        typeof photo.mimeType !== 'string' ||
        !/^(image\/(jpeg|png|webp|gif|avif|heic|heif|bmp|tiff)|application\/octet-stream)$/.test(photo.mimeType)) {
      throw new Error('O arquivo contém uma referência de foto inválida.');
    }
    return { path: photo.path, mimeType: photo.mimeType };
  });
  if (new Set(photos.map((photo) => photo.path)).size !== photos.length) {
    throw new Error('O produto contém fotos repetidas.');
  }
  const product = {
    id: item.id, name: item.name, description: item.description, priceCents: price(item.priceCents),
    category, fillings, photos,
    ...(item.minimumQuantity == null ? {} : { minimumQuantity: price(item.minimumQuantity) }),
    ...(item.sortOrder == null ? {} : { sortOrder: price(item.sortOrder) }),
    ...(item.estimatedWeightGrams == null ? {} : { estimatedWeightGrams: price(item.estimatedWeightGrams) }),
  };
  const problem = validateProductInput({ ...product, photos: [] });
  if (problem) throw new Error(`${product.name}: ${problem}`);
  return product;
}

export function readCatalogManifest(raw: unknown): CatalogExport {
  const manifest = object(raw);
  if (manifest.version !== 1 || manifest.currency !== CURRENCY || !Array.isArray(manifest.products)) {
    throw new Error('Versão ou moeda do catálogo incompatível.');
  }
  const products = manifest.products.map(readProduct);
  if (new Set(products.map((product) => product.id)).size !== products.length) {
    throw new Error('O catálogo contém produtos duplicados.');
  }
  return { version: 1, currency: CURRENCY, products };
}

/** Parses the portable snapshot completely before any local or Drive writes. */
export function readCatalogArchive(bytes: Uint8Array): ImportedCatalog {
  const paths = new Set<string>();
  const files = unzipSync(bytes, { filter: (entry) => {
    if (entry.name !== 'catalog.json' && !photoPath.test(entry.name)) return false;
    if (paths.has(entry.name) || paths.size >= 20_000 || entry.originalSize > maxFileBytes) {
      throw new Error('O ZIP contém arquivos duplicados ou acima dos limites permitidos.');
    }
    paths.add(entry.name);
    return true;
  } });
  if (!files['catalog.json']) throw new Error('O ZIP não contém catalog.json.');
  const catalog = readCatalogManifest(JSON.parse(strFromU8(files['catalog.json'])));
  const photos = new Map<string, Blob>();
  for (const product of catalog.products) {
    for (const photo of product.photos) {
      const file = files[photo.path];
      if (!file || file.byteLength === 0 || file.byteLength > maxFileBytes) {
        throw new Error(`Foto ausente ou inválida: ${photo.path}`);
      }
      const previous = photos.get(photo.path);
      if (previous && previous.type !== photo.mimeType) {
        throw new Error(`Tipo de foto inconsistente: ${photo.path}`);
      }
      if (!previous) photos.set(photo.path, new Blob([new Uint8Array(file)], { type: photo.mimeType }));
    }
  }
  return { catalog, photos };
}

export function pickCatalogArchive(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.zip,application/zip';
    input.hidden = true;
    const finish = (file: File | null) => { input.remove(); resolve(file); };
    input.addEventListener('change', () => finish(input.files?.[0] ?? null), { once: true });
    input.addEventListener('cancel', () => finish(null), { once: true });
    document.body.appendChild(input);
    input.click();
  });
}
