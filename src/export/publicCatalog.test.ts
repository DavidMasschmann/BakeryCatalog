import { describe, expect, it } from '@jest/globals';
import { parsePublishedCatalog } from './publicCatalog';
import { parseDocument } from '../data/types';

describe('public catalog', () => {
  const product = {
    id: 'torta', name: 'Torta Fria', description: '', category: 'bolos',
    priceCents: 5500, estimatedWeightGrams: 1500,
    fillings: [{ name: 'Frango', priceCents: 5500 }],
    photos: [{ path: 'photos/photo-1.png', mimeType: 'image/png' }],
  };
  const manifest = {
    version: 1, currency: 'BRL', publicationId: 'version-1', publishedAt: '2026-12-20T00:00:00Z', products: [product],
  };
  it('reads only public product and versioned photo references', () => {
    const catalog = parsePublishedCatalog(manifest, 'https://example.test/published');
    expect(catalog.products[0]).toMatchObject({
      estimatedWeightGrams: 1500,
      photos: [{ publicUri: 'https://example.test/published/version-1/photos/photo-1.png' }],
    });
    expect(parseDocument({ products: catalog.products }).products[0].estimatedWeightGrams).toBe(1500);
  });
  it('rejects zero prices and invalid publication paths', () => {
    expect(() => parsePublishedCatalog({ ...manifest, products: [{ ...product, priceCents: 0 }] }, '/published')).toThrow();
    expect(() => parsePublishedCatalog({ ...manifest, publicationId: '../private' }, '/published')).toThrow();
  });
});
