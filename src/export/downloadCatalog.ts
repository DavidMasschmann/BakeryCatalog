import type { Product } from '../data/types';
import { downloadPhoto } from '../drive/photos';

type SavePicker = (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) =>
  Promise<{ createWritable(): Promise<WritableStream<ArrayBuffer>> }>;

export type CatalogDownload = { url: string; filename: string };

export async function downloadCatalog(
  products: readonly Product[],
  accessToken: string | null,
  onProgress: (completed: number, total: number) => void,
): Promise<'saved' | CatalogDownload | null> {
  if (!accessToken && products.some((product) => !product.deleted && product.photos.length > 0)) {
    throw new Error('Conecte o Google Drive para incluir as fotos na exportação.');
  }

  const filename = 'catalogo-jocelinos.zip';
  const browser = window as Window & { showSaveFilePicker?: SavePicker };
  let writer: WritableStreamDefaultWriter<ArrayBuffer> | undefined;
  if (browser.showSaveFilePicker) {
    try {
      const handle = await browser.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: 'Arquivo ZIP', accept: { 'application/zip': ['.zip'] } }],
      });
      writer = (await handle.createWritable()).getWriter();
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return null;
      // Embedded browsers may expose the picker but block opening it.
      if (!(error instanceof DOMException && error.name === 'SecurityError')) throw error;
    }
  }

  const chunks: ArrayBuffer[] = [];
  try {
    const { writeCatalogArchive } = await import('./catalogArchive');
    await writeCatalogArchive(products, (photo) => downloadPhoto(accessToken!, photo), (chunk) => {
      if (writer) return writer.write(chunk);
      chunks.push(chunk);
    }, onProgress);
    if (writer) {
      await writer.close();
      return 'saved';
    }
    return { url: URL.createObjectURL(new Blob(chunks, { type: 'application/zip' })), filename };
  } catch (error) {
    await writer?.abort().catch(() => undefined);
    throw error;
  }
}

export function saveCatalogDownload(download: CatalogDownload): void {
  const link = document.createElement('a');
  link.href = download.url;
  link.download = download.filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}
