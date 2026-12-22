export interface PaginationParams {
  page: number;
  limit: number;
  offset: number;
  search: string;
  sortBy: string;
  sortDir: 'ASC' | 'DESC';
}

export interface PaginatedResult<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

/**
 * Safely parse pagination, search, and whitelisted sort parameters.
 * Never allows arbitrary column names into ORDER BY (prevents SQL injection).
 */
export function parsePagination(
  query: Record<string, unknown>,
  allowedSorts: Record<string, string>,
  defaultSortKey: string,
  defaultSortDir: 'ASC' | 'DESC' = 'DESC',
): PaginationParams {
  const rawPage = Number(query.page ?? 1);
  const rawLimit = Number(query.limit ?? 20);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const limit =
    Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(Math.floor(rawLimit), 200) : 20;
  const search = typeof query.search === 'string' ? query.search.trim() : '';

  const requestedSort = typeof query.sortBy === 'string' ? query.sortBy : defaultSortKey;
  const sortBy = allowedSorts[requestedSort] ?? allowedSorts[defaultSortKey];

  const requestedDir =
    typeof query.sortDir === 'string' ? query.sortDir.toUpperCase() : defaultSortDir;
  const sortDir: 'ASC' | 'DESC' = requestedDir === 'ASC' ? 'ASC' : 'DESC';

  return {
    page,
    limit,
    offset: (page - 1) * limit,
    search,
    sortBy,
    sortDir,
  };
}

export function buildPaginated<T>(
  data: T[],
  total: number,
  page: number,
  limit: number,
): PaginatedResult<T> {
  return {
    data,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}
