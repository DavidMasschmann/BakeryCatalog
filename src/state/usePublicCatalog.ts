import { useCallback, useEffect, useState } from 'react';
import { loadPublishedCatalog, type PublishedCatalog } from '../export/publicCatalog';

let cachedCatalog: PublishedCatalog | null = null;

export function usePublicCatalog(active: boolean) {
  const [catalog, setCatalog] = useState(cachedCatalog);
  const [loading, setLoading] = useState(active && !cachedCatalog);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const next = await loadPublishedCatalog();
    cachedCatalog = next;
    setCatalog(next);
    setError(null);
    return next;
  }, []);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    void loadPublishedCatalog().then((next) => {
      cachedCatalog = next;
      if (!cancelled) {
        setCatalog(next);
        setError(null);
      }
    }).catch(() => {
      if (!cancelled) setError('Não foi possível atualizar o catálogo publicado.');
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [active]);

  return { products: catalog?.products ?? [], catalog, loading, error, refresh };
}
