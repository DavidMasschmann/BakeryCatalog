import { describe, expect, it } from '@jest/globals';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { PhotoRef, Product } from '../data/types';
import { writeCatalogArchive, type CatalogExport } from './catalogArchive';
import { readCatalogArchive } from './importCatalog';

const photo: PhotoRef = { fileId: 'private-drive-file-id', mimeType: 'image/png' };
const product: Product = {
  id: 'bolo',
  name: 'Bolo de chocolate',
  description: 'Feito com cacau',
  priceCents: 1250,
  category: 'bolos',
  fillings: [{ name: 'Ganache', priceCents: 1550 }],
  photos: [photo],
  createdAt: 1,
  updatedAt: 2,
  deleted: false,
};

describe('writeCatalogArchive', () => {
  it('exports visible products and photo bytes with relative paths, without including Drive file IDs', async () => {
    const chunks: Uint8Array[] = [];
    const photosLoaded: string[] = [];
    const progress: number[][] = [];
    const bytes = Uint8Array.of(11, 22, 33);

    await writeCatalogArchive(
      [product, { ...product, id: 'torta', estimatedWeightGrams: 1500 }, {
        ...product, id: 'deleted', deleted: true, photos: [{ ...photo, fileId: 'deleted-drive-id' }],
      }],
      async (ref) => {
        photosLoaded.push(ref.fileId);
        return new Blob([bytes], { type: 'image/png' });
      },
      (chunk) => { chunks.push(new Uint8Array(chunk)); },
      (completed, total) => progress.push([completed, total]),
    );

    const archive = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
    let offset = 0;
    for (const chunk of chunks) {
      archive.set(chunk, offset);
      offset += chunk.length;
    }
    const files = unzipSync(archive);
    const json = strFromU8(files['catalog.json']);
    const catalog = JSON.parse(json) as CatalogExport;

    expect(Object.keys(files).sort()).toEqual(['catalog.json', 'photos/photo-bolo-1.png']);
    expect([...files['photos/photo-bolo-1.png']]).toEqual([...bytes]);
    expect(photosLoaded).toEqual([photo.fileId]);
    expect(progress).toEqual([[0, 1], [1, 1]]);
    expect(json).not.toContain(photo.fileId);
    expect(catalog).toEqual({
      version: 1,
      currency: 'BRL',
      products: ['bolo', 'torta'].map((id) => ({
        id, name: product.name, description: product.description, priceCents: 1250,
        category: 'bolos', fillings: product.fillings,
        ...(id === 'torta' ? { estimatedWeightGrams: 1500 } : {}),
        photos: [{ path: 'photos/photo-bolo-1.png', mimeType: 'image/png' }],
      })),
    });
    const imported = readCatalogArchive(archive);
    expect(imported.catalog).toEqual(catalog);
    const restored = imported.photos.get('photos/photo-bolo-1.png')!;
    expect(restored.type).toBe('image/png');
    expect([...new Uint8Array(await restored.arrayBuffer())]).toEqual([...bytes]);
  });

  it('rejects a ZIP that references an absent photo before importing anything', () => {
    const manifest = {
      version: 1, currency: 'BRL', products: [{
        ...product, photos: [{ path: 'photos/photo-1.png', mimeType: 'image/png' }],
      }],
    };
    expect(() => readCatalogArchive(zipSync({ 'catalog.json': strToU8(JSON.stringify(manifest)) })))
      .toThrow('Foto ausente');
  });

  it('accepts earlier photo filenames and new minimum and ordering metadata', () => {
    const item = {
      ...product, category: 'salgados', minimumQuantity: 75, sortOrder: 2,
      photos: [{ path: 'photos/photo-1.png', mimeType: 'image/png' }],
    };
    const archive = zipSync({
      'catalog.json': strToU8(JSON.stringify({ version: 1, currency: 'BRL', products: [item] })),
      'photos/photo-1.png': Uint8Array.of(1, 2),
    });
    expect(readCatalogArchive(archive).catalog.products[0]).toMatchObject({ minimumQuantity: 75, sortOrder: 2 });
  });

  it('rejects invalid prices and duplicate product IDs', () => {
    const zip = (products: unknown[]) => zipSync({
      'catalog.json': strToU8(JSON.stringify({ version: 1, currency: 'BRL', products })),
    });
    const item = { ...product, photos: [] };
    expect(() => readCatalogArchive(zip([{ ...item, priceCents: 1.25 }]))).toThrow('preço inválido');
    expect(() => readCatalogArchive(zip([item, item]))).toThrow('produtos duplicados');
  });

  it('reports a failed photo download instead of completing an incomplete export', async () => {
    await expect(writeCatalogArchive([product], async () => {
      throw new Error('Photo unavailable');
    }, () => undefined)).rejects.toThrow('Photo unavailable');
  });
});
