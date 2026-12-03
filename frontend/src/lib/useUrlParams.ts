import { useCallback } from 'react';
import { useSearchParams } from 'react-router';

/**
 * Filter state kept in the URL query string. Changing any key other than `page` resets to page 1.
 */
export function useUrlParams() {
  const [params, setParams] = useSearchParams();

  const update = useCallback(
    (changes: Record<string, string | undefined>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(changes)) {
            if (value === undefined || value === '') next.delete(key);
            else next.set(key, value);
          }
          if (!('page' in changes) && !('order' in changes) && !('product' in changes)) {
            next.delete('page');
          }
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  return { params, update };
}
