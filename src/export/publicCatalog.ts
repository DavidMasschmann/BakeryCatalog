import { readCatalogManifest } from './importCatalog';
import type { Product } from '../data/types';

export type PublishedCatalog = {
  publicationId: string;
  publishedAt: string;
  products: Product[];
};

export function parsePublishedCatalog(raw: unknown, baseUrl: string): PublishedCatalog {
  if (!raw || typeof raw !== 'object') throw new Error('Catálogo público inválido.');
  const metadata = raw as { publicationId?: unknown; publishedAt?: unknown };
  if (typeof metadata.publicationId !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(metadata.publicationId) ||
      typeof metadata.publishedAt !== 'string' || !Number.isFinite(Date.parse(metadata.publishedAt))) {
    throw new Error('Catálogo público sem versão válida.');
  }
  const catalog = readCatalogManifest(raw);
  if (catalog.products.some((product) => product.priceCents <= 0 || product.fillings.some((filling) => filling.priceCents <= 0))) {
    throw new Error('O catálogo público contém produtos sem preço.');
  }
  const products = catalog.products.map((product): Product => ({
    ...product,
    deleted: false,
    createdAt: 0,
    updatedAt: Date.parse(metadata.publishedAt as string),
    photos: product.photos.map((photo) => ({
      fileId: `public:${metadata.publicationId}/${photo.path}`,
      mimeType: photo.mimeType,
      publicUri: `${baseUrl}/${metadata.publicationId}/${photo.path}`,
    })),
  })).sort((a, b) => (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER));
  return { publicationId: metadata.publicationId, publishedAt: metadata.publishedAt, products };
}

export async function loadPublishedCatalog(): Promise<PublishedCatalog> {
  const baseUrl = typeof window !== 'undefined' && window.location
    ? new URL('/published', window.location.origin).href.replace(/\/$/, '')
    : process.env.EXPO_PUBLIC_CATALOG_URL?.replace(/\/$/, '');
  if (!baseUrl) throw new Error('O endereço do catálogo público não foi configurado.');
  const response = await fetch(`${baseUrl}/catalog.json`, { cache: 'no-store' });
  if (!response.ok) throw new Error('Não foi possível carregar o catálogo público.');
  return parsePublishedCatalog(await response.json(), baseUrl);
}
