import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ProductInput, applyProductEdit, createProduct, moveProduct, tombstone, validateProductInput } from '../data/catalog';
import { newId } from '../data/id';
import { loadLocalDocument, saveLocalDocument } from '../data/repository';
import { syncDocument, type SyncOutcome } from '../data/sync';
import {
  DbDocument,
  PhotoRef,
  Product,
  emptyDocument,
  normalizeDocument,
  visibleProducts,
} from '../data/types';
import { deletePhoto, uploadPhoto } from '../drive/photos';
import { describeDriveError } from '../drive/errors';
import type { ImportedCatalog } from '../export/importCatalog';
import { useAuth } from './AuthContext';

export type PendingPhoto = {
  uri: string;
  mimeType: string;
};

export type ProductDraft = ProductInput & {
  /** Local images that still need to be uploaded to Drive on save. */
  photoSequence?: (PhotoRef | PendingPhoto)[];
};

/** Coarse status for the header indicator; `message` carries the detail. */
export type SyncState = 'local' | 'syncing' | 'synced' | 'error';

type CatalogContextValue = {
  products: Product[];
  loading: boolean;
  message: string;
  syncing: boolean;
  syncState: SyncState;
  getProduct: (id: string) => Product | undefined;
  saveProduct: (draft: ProductDraft, productId?: string) => Promise<void>;
  removeProduct: (productId: string) => Promise<void>;
  reorderProduct: (productId: string, to: number) => Promise<void>;
  importCatalog: (archive: ImportedCatalog, onProgress?: (done: number, total: number) => void) => Promise<void>;
  sync: () => Promise<void>;
};

const SYNC_MESSAGES: Record<SyncOutcome['status'], string> = {
  created: 'Catálogo criado no Google Drive',
  'in-sync': 'Sincronizado com o Google Drive',
  pulled: 'Atualizado do Google Drive',
  pushed: 'Salvo no Google Drive',
};

const CatalogContext = createContext<CatalogContextValue | null>(null);

export function CatalogProvider({ children }: { children: ReactNode }) {
  const { accessToken } = useAuth();
  const [doc, setDoc] = useState<DbDocument>(emptyDocument);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState('Salvo neste dispositivo');
  const [syncState, setSyncState] = useState<SyncState>('local');

  // Sync runs outside React's render cycle, so it reads the newest document and
  // serialises itself through refs rather than through state closures.
  const docRef = useRef<DbDocument>(emptyDocument());
  const syncingRef = useRef(false);
  const queuedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void loadLocalDocument().then((loaded) => {
      if (cancelled) return;
      docRef.current = loaded;
      setDoc(loaded);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Local cache is written before any network call so the app stays usable offline.
  const persist = useCallback(async (next: DbDocument) => {
    docRef.current = next;
    setDoc(next);
    await saveLocalDocument(next);
  }, []);

  /**
   * Pull + merge + push. At most one request runs at a time: a mutation that
   * arrives mid-flight sets `queuedRef`, and the loop repeats with the newer
   * document instead of racing a second write against the same ETag.
   */
  const runSync = useCallback(
    async ({ announce }: { announce: boolean }) => {
      const token = accessToken;
      if (!token) {
        if (announce) {
          setMessage('Conecte o Google Drive em Configurações primeiro');
          setSyncState('error');
        }
        return false;
      }

      if (syncingRef.current) {
        queuedRef.current = true;
        return false;
      }

      syncingRef.current = true;
      setSyncing(true);
      setSyncState('syncing');
      setMessage('Sincronizando...');

      try {
        do {
          queuedRef.current = false;
          const snapshot = docRef.current;
          const outcome = await syncDocument(token, snapshot);
          if (docRef.current !== snapshot) {
            // A local save or deletion landed while Drive was syncing.
            queuedRef.current = true;
            continue;
          }
          await persist(outcome.doc);
          setMessage(SYNC_MESSAGES[outcome.status]);
        } while (queuedRef.current);
        setSyncState('synced');
        return true;
      } catch (error) {
        queuedRef.current = false;
        setMessage(describeDriveError(error));
        setSyncState('error');
        return false;
      } finally {
        syncingRef.current = false;
        setSyncing(false);
      }
    },
    [accessToken, persist],
  );

  // Fetch from Drive on launch, and again whenever a session appears. Deferred
  // out of the effect body: runSync sets state immediately, which React flags as
  // a cascading render if done during the effect.
  useEffect(() => {
    if (loading || !accessToken) return;
    const timer = setTimeout(() => {
      void runSync({ announce: false });
    }, 0);
    return () => clearTimeout(timer);
  }, [loading, accessToken, runSync]);

  const saveProduct = useCallback(
    async (draft: ProductDraft, productId?: string) => {
      const sequence = draft.photoSequence ?? draft.photos;
      const id = productId ?? newId();
      const input: ProductInput = {
        name: draft.name,
        description: draft.description,
        priceCents: draft.priceCents,
        category: draft.category ?? null,
        minimumQuantity: draft.minimumQuantity,
        estimatedWeightGrams: draft.estimatedWeightGrams,
        fillings: draft.fillings,
        photos: draft.photos,
      };

      // Validate before uploading so an invalid form never creates orphan files.
      const problem = validateProductInput(input);
      if (problem) throw new Error(problem);

      if (sequence.some((photo) => 'uri' in photo) && !accessToken) {
        throw new Error('Conecte o Google Drive em Configurações para anexar fotos.');
      }

      const uploaded: PhotoRef[] = [];
      const ordered: PhotoRef[] = [];
      for (const photo of sequence) {
        if ('fileId' in photo) {
          ordered.push(photo);
          continue;
        }
        try {
          const ref = await uploadPhoto(accessToken!, id, photo.uri, photo.mimeType);
          uploaded.push(ref);
          ordered.push(ref);
        } catch (cause) {
          if (accessToken) {
            await Promise.allSettled(uploaded.map((photo) => deletePhoto(accessToken, photo)));
          }
          throw new Error(describeDriveError(cause));
        }
      }

      const savedInput: ProductInput = {
        ...input,
        photos: ordered,
      };

      const current = docRef.current;
      const existing = productId
        ? current.products.find((product) => product.id === productId)
        : undefined;
      const now = Math.max(Date.now(), (existing?.updatedAt ?? 0) + 1);
      const saved = existing
        ? applyProductEdit(existing, savedInput, now)
        : createProduct(savedInput, id, now);

      await persist(
        normalizeDocument([
          ...current.products.filter((product) => product.id !== saved.id),
          saved,
        ]),
      );

      // Removing a photo orphans its Drive file; clean up whatever is no longer
      // referenced now that the document write has succeeded.
      if (existing && accessToken) {
        const kept = new Set(saved.photos.map((photo) => photo.fileId));
        const removed = existing.photos.filter((photo) => !kept.has(photo.fileId));
        await Promise.allSettled(removed.map((photo) => deletePhoto(accessToken, photo)));
      }

      void runSync({ announce: false });
    },
    [accessToken, persist, runSync],
  );

  const reorderProduct = useCallback(async (productId: string, to: number) => {
    const next = moveProduct(docRef.current, productId, to, Date.now());
    if (next === docRef.current) return;
    await persist(next);
    void runSync({ announce: false });
  }, [persist, runSync]);

  const removeProduct = useCallback(
    async (productId: string) => {
      const current = docRef.current;
      const existing = current.products.find((product) => product.id === productId);
      if (!existing) return;

      const now = Date.now();
      await persist(
        normalizeDocument(
          current.products.map((product) =>
            product.id === productId ? tombstone(product, now) : product,
          ),
        ),
      );

      if (existing.photos.length > 0 && accessToken) {
        await Promise.allSettled(existing.photos.map((photo) => deletePhoto(accessToken, photo)));
      }

      void runSync({ announce: false });
    },
    [accessToken, persist, runSync],
  );

  const importCatalog = useCallback(
    async (archive: ImportedCatalog, onProgress?: (done: number, total: number) => void) => {
      const incoming = archive.catalog.products;
      const total = incoming.reduce((count, product) => count + product.photos.length, 0);
      if (total > 0 && !accessToken) {
        throw new Error('Conecte o Google Drive para importar as fotos.');
      }

      const uploaded: PhotoRef[] = [];
      const inputById = new Map<string, ProductInput>();
      onProgress?.(0, total);
      try {
        for (const product of incoming) {
          const photos: PhotoRef[] = [];
          for (const photo of product.photos) {
            const blob = archive.photos.get(photo.path);
            if (!blob) throw new Error(`Foto ausente: ${photo.path}`);
            const uri = URL.createObjectURL(blob);
            try {
              const ref = await uploadPhoto(accessToken!, product.id, uri, photo.mimeType);
              uploaded.push(ref);
              photos.push(ref);
              onProgress?.(uploaded.length, total);
            } finally {
              URL.revokeObjectURL(uri);
            }
          }
          inputById.set(product.id, { ...product, photos });
        }
      } catch (cause) {
        if (accessToken) {
          await Promise.allSettled(uploaded.map((photo) => deletePhoto(accessToken, photo)));
        }
        throw cause;
      }

      // Publish all imported products together. Keep products absent from the ZIP,
      // and retain existing Drive photos until no remote catalog can depend on them.
      const current = new Map(docRef.current.products.map((product) => [product.id, product]));
      const replacedPhotos: PhotoRef[] = [];
      for (const [id, input] of inputById) {
        const existing = current.get(id);
        if (existing) replacedPhotos.push(...existing.photos);
        const now = Math.max(Date.now(), (existing?.updatedAt ?? 0) + 1);
        const next = createProduct({ ...input, sortOrder: input.sortOrder ?? existing?.sortOrder }, id, now);
        current.set(id, existing ? { ...next, createdAt: existing.createdAt } : next);
      }
      await persist(normalizeDocument([...current.values()]));
      const synced = await runSync({ announce: false });
      if (synced && accessToken) {
        const kept = new Set(docRef.current.products.filter((product) => !product.deleted)
          .flatMap((product) => product.photos.map((photo) => photo.fileId)));
        const removed = new Map(replacedPhotos.filter((photo) => !kept.has(photo.fileId))
          .map((photo) => [photo.fileId, photo]));
        await Promise.allSettled([...removed.values()].map((photo) => deletePhoto(accessToken, photo)));
      }
    },
    [accessToken, persist, runSync],
  );

  const sync = useCallback(async () => { await runSync({ announce: true }); }, [runSync]);

  const value = useMemo<CatalogContextValue>(
    () => ({
      products: visibleProducts(doc),
      loading,
      message,
      syncing,
      syncState,
      getProduct: (id: string) => doc.products.find((product) => product.id === id && !product.deleted),
      saveProduct,
      removeProduct,
      reorderProduct,
      importCatalog,
      sync,
    }),
    [doc, loading, message, syncing, syncState, saveProduct, removeProduct, reorderProduct, importCatalog, sync],
  );

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}

export function useCatalog(): CatalogContextValue {
  const value = useContext(CatalogContext);
  if (!value) throw new Error('useCatalog must be used inside CatalogProvider');
  return value;
}
