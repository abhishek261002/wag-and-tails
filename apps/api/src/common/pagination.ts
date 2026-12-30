// Query string params always arrive as strings. Controllers that type their
// query object as `any` give Nest's ValidationPipe no target metadata to
// convert against, so page/pageSize pass through unconverted — and Prisma's
// `take`/`skip` require actual integers, not numeric strings. Coerce them
// here before they reach any service.
export function parsePagination<T extends Record<string, any>>(query: T): T {
  return {
    ...query,
    ...(query['page'] !== undefined ? { page: whole(query['page'], 1, 100_000) } : {}),
    ...(query['pageSize'] !== undefined ? { pageSize: whole(query['pageSize'], 20, 500) } : {}),
  };
}

/** A whole number from 1 up to `max`; anything unreadable becomes `fallback`. */
function whole(v: unknown, fallback: number, max: number): number {
  const n = parseInt(String(v), 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, 1), max) : fallback;
}
