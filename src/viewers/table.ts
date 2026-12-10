// textContent only: cell values come from untrusted files.
export function table(rows: unknown[][], limit = 5000): HTMLElement {
  const t = document.createElement('table')
  for (const row of rows.slice(0, limit)) {
    const tr = t.insertRow()
    for (const v of row) tr.insertCell().textContent = v instanceof Date ? v.toISOString() : String(v ?? '')
  }
  // shortcut: DOM table capped at `limit` rows, swap for a virtual canvas grid when big sheets matter
  if (rows.length > limit) t.createCaption().textContent = `First ${limit} of ${rows.length} rows`
  return t
}
