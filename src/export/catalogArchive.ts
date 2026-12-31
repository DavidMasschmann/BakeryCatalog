import { Zip, ZipPassThrough, strToU8 } from 'fflate';
import type { PhotoRef, Product } from '../data/types';
import { CURRENCY } from '../drive/config';
import { DEFAULT_MINIMUM_QUANTITY, requiresMinimumQuantity } from '../data/categories';

export type ExportedPhoto = { path: string; mimeType: string };
export type ExportedProduct = Pick<Product, 'id' | 'name' | 'description' | 'priceCents' | 'category' | 'fillings' | 'minimumQuantity' | 'sortOrder' | 'estimatedWeightGrams'> & {
  photos: ExportedPhoto[];
};
export type CatalogExport = { version: 1; currency: string; products: ExportedProduct[] };

const photoExtensions = new Map([
  ['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp'], ['image/gif', 'gif'],
  ['image/avif', 'avif'], ['image/heic', 'heic'], ['image/heif', 'heif'], ['image/bmp', 'bmp'],
  ['image/tiff', 'tif'],
]);
const maxFileBytes = 25 * 1024 * 1024;
const maxArchiveBytes = 0xffffffff;

/** Writes a ZIP incrementally so desktop browsers can save directly to disk. */
export async function writeCatalogArchive(
  products: readonly Product[],
  loadPhoto: (photo: PhotoRef) => Promise<Blob>,
  writeChunk: (chunk: ArrayBuffer) => void | Promise<void>,
  onProgress?: (completed: number, total: number) => void,
): Promise<void> {
  const visible = products.filter((product) => !product.deleted);
  const refs = new Map<string, { photo: PhotoRef; productId: string }>();
  for (const product of visible) {
    for (const photo of product.photos) {
      if (!refs.has(photo.fileId)) refs.set(photo.fileId, { photo, productId: product.id });
    }
  }
  if (refs.size + 1 > 20_000) {
    throw new Error('O catálogo excede o limite de 20.000 arquivos do plano gratuito da Cloudflare.');
  }

  const exportedPhotos = new Map<string, ExportedPhoto>();
  let archiveError: Error | null = null;
  let archiveBytes = 0;
  let pending: Uint8Array[] = [];
  const zip = new Zip((error, chunk) => {
    if (error) archiveError = error;
    else pending.push(chunk);
  });

  async function flush() {
    if (archiveError) throw archiveError;
    const chunks = pending;
    pending = [];
    for (const chunk of chunks) {
      archiveBytes += chunk.byteLength;
      if (archiveBytes > maxArchiveBytes) {
        throw new Error('O catálogo excede o limite de 4 GiB deste arquivo ZIP.');
      }
      await writeChunk(new Uint8Array(chunk).buffer);
    }
  }

  async function addFile(path: string, bytes: Uint8Array) {
    if (bytes.byteLength > maxFileBytes) {
      throw new Error(`${path} excede o limite de 25 MiB por arquivo da Cloudflare.`);
    }
    const entry = new ZipPassThrough(path);
    zip.add(entry);
    entry.push(bytes, true);
    await flush();
  }

  onProgress?.(0, refs.size);
  try {
    for (const { photo, productId } of refs.values()) {
      const blob = await loadPhoto(photo);
      const detected = blob.type.split(';')[0].trim().toLowerCase();
      const declared = photo.mimeType.toLowerCase();
      const mimeType = photoExtensions.has(detected)
        ? detected
        : photoExtensions.has(declared) ? declared : 'application/octet-stream';
      const owner = productId.replace(/[^a-zA-Z0-9_-]/g, '_');
      const path = `photos/photo-${owner}-${exportedPhotos.size + 1}.${photoExtensions.get(mimeType) ?? 'bin'}`;
      if (blob.size > maxFileBytes) {
        throw new Error(`${path} excede o limite de 25 MiB por arquivo da Cloudflare.`);
      }
      await addFile(path, new Uint8Array(await blob.arrayBuffer()));
      exportedPhotos.set(photo.fileId, { path, mimeType });
      onProgress?.(exportedPhotos.size, refs.size);
    }

    const catalog: CatalogExport = {
      version: 1,
      currency: CURRENCY,
      products: visible.map(({ id, name, description, priceCents, category, fillings, photos, minimumQuantity, sortOrder, estimatedWeightGrams }) => ({
        id, name, description, priceCents, category: category ?? null, fillings,
        ...(requiresMinimumQuantity(category) ? { minimumQuantity: minimumQuantity ?? DEFAULT_MINIMUM_QUANTITY } : {}),
        ...(sortOrder !== undefined ? { sortOrder } : {}),
        ...(estimatedWeightGrams !== undefined ? { estimatedWeightGrams } : {}),
        photos: photos.map((photo) => exportedPhotos.get(photo.fileId)!),
      })),
    };
    await addFile('catalog.json', strToU8(JSON.stringify(catalog, null, 2)));
    zip.end();
    await flush();
  } catch (error) {
    zip.terminate();
    throw error;
  }
}
