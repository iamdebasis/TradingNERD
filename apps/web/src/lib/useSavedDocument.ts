import { useCallback, useEffect, useRef, useState } from 'react';
import { type DocumentApi, documentSaves } from './documentSaves';

/**
 * A document the gateway keeps (a watchlist, the flags): loaded once, retried every `retryMs`
 * until it loads, and saved back after every edit (documentSaves). Nothing is saved before it has
 * loaded, so a gateway that is briefly unreachable can never overwrite what it holds with an
 * empty or default one.
 *
 * `api` may change (another watchlist opened): the hook then starts over from nothing and
 * loads the new document once the edits still on their way to the gateway have been saved, so
 * a list opened again never shows less than was typed into it, one whose save failed included.
 * Each document's edits are saved to that document, whichever is shown by then. Null shows
 * nothing.
 */
export function useSavedDocument<T>(api: DocumentApi<T> | null, retryMs: number) {
  const [doc, setDoc] = useState<T | null>(null);
  const current = useRef<T | null>(null);

  useEffect(() => {
    current.current = null;
    setDoc(null);
    if (!api) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      // Edits still being saved go first, so the document comes back with them.
      await documentSaves.whenSaved();
      if (abort.signal.aborted) return;
      api.load(abort.signal).then(
        (loaded) => {
          if (abort.signal.aborted) return;
          // An edit that couldn't be saved is newer than what the gateway has.
          current.current = documentSaves.editedOf(api) ?? loaded;
          setDoc(current.current);
        },
        () => {
          if (!abort.signal.aborted) timer = setTimeout(load, retryMs);
        },
      );
    };
    void load();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [api, retryMs]);

  const edit = useCallback(
    (change: (doc: T) => T) => {
      const before = current.current;
      if (!before || !api) return;
      const next = change(before);
      if (next === before) return;
      current.current = next;
      setDoc(next);
      documentSaves.put(api, next);
    },
    [api],
  );

  return { doc, edit };
}
