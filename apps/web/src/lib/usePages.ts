import { useEffect, useRef, useState } from 'react';

/**
 * The page and page size of a list the server pages, for `Pagination`.
 *
 * `restart` on every change of search or a filter: what is chosen starts from
 * the first page. `total` is the last answer's count (pass it once it is
 * known); when deleting empties the last page, the one before it is shown.
 * Put `top` on the search row, with a scroll margin as tall as the top bar.
 */
export function usePages() {
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const top = useRef<HTMLDivElement>(null);
  return {
    page,
    perPage,
    top,
    restart: () => setPage(1),
    onPage: setPage,
    onPerPage: (size: number) => {
      setPerPage(size);
      setPage(1);
    },
  };
}

export type Pages = ReturnType<typeof usePages>;

/** Keeps the page inside the list once its length is known. */
export function useWithin({ page, perPage, onPage }: Pages, total: number | undefined) {
  const last = total === undefined ? null : Math.max(1, Math.ceil(total / perPage));
  useEffect(() => {
    if (last !== null && page > last) onPage(last);
  }, [last, page, onPage]);
}
