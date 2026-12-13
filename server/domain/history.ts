/** The rows of an append-only table that nothing has replaced. */
export function current<T extends { id: string; supersedesId?: string | null }>(rows: T[]) {
  const replaced = new Set(rows.map((r) => r.supersedesId));
  return rows.filter((r) => !replaced.has(r.id));
}
