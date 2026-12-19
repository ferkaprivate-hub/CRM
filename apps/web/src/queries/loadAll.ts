import { MAX_PAGE_SIZE } from '@edu/contracts';
import type { ListParams, Paginated } from '@/api/resources';

/** How many pages are asked for at the same moment. */
const TOGETHER = 5;

/**
 * Every row of a list, page after page: the API gives at most `MAX_PAGE_SIZE`
 * at a time, whatever is asked for, so `pageSize: 500` quietly showed the
 * first 100. In the API's own order, each row once: one added between two
 * pages could come twice.
 *
 * For lists a person can look through and for pickers. Payments, expenses,
 * the Students list and activity grow without end: ask the server for a page,
 * and for the sums (`/payments/summary`, `/expenses/summary`).
 */
export async function loadAll<T extends { id: string }>(
  list: (params: ListParams) => Promise<Paginated<T>>,
  params: ListParams = {},
): Promise<T[]> {
  const pageOf = (page: number) => list({ ...params, page, pageSize: MAX_PAGE_SIZE });
  const first = await pageOf(1);
  const pages = [first];
  for (let page = 2; page <= first.totalPages; page += TOGETHER) {
    const asked = Math.min(TOGETHER, first.totalPages - page + 1);
    pages.push(...(await Promise.all(Array.from({ length: asked }, (_, i) => pageOf(page + i)))));
  }
  const byId = new Map<string, T>();
  for (const { items } of pages) for (const item of items) if (!byId.has(item.id)) byId.set(item.id, item);
  return [...byId.values()];
}
