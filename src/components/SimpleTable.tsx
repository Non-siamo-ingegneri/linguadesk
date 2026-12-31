'use client';

import { useMemo, useState } from 'react';
import { Search, ArrowUpDown } from 'lucide-react';

export interface ColumnDef<T> {
  key: string;
  label: string;
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
}

export function SimpleTable<T>({
  rows,
  columns,
  searchPlaceholder = 'Cerca...',
  getSearchText,
  getRowKey,
  filters,
  loading = false,
  error = null,
  emptyText = 'Nessun elemento trovato.',
}: {
  rows: T[];
  columns: ColumnDef<T>[];
  searchPlaceholder?: string;
  getSearchText?: (row: T) => string;
  getRowKey?: (row: T, index: number) => string | number;
  filters?: React.ReactNode;
  loading?: boolean;
  error?: string | null;
  emptyText?: string;
}) {
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortAsc, setSortAsc] = useState(true);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = rows;
    if (q && getSearchText) {
      list = rows.filter((r) => getSearchText(r).toLowerCase().includes(q));
    }
    if (sortKey) {
      const col = columns.find((c) => c.key === sortKey);
      if (col?.sortValue) {
        const getter = col.sortValue;
        list = [...list].sort((a, b) => {
          const va = getter(a);
          const vb = getter(b);
          if (va < vb) return sortAsc ? -1 : 1;
          if (va > vb) return sortAsc ? 1 : -1;
          return 0;
        });
      }
    }
    return list;
  }, [rows, query, getSearchText, sortKey, sortAsc, columns]);

  function toggleSort(key: string) {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  }

  return (
    <div className="space-y-3">
      {(getSearchText || filters) && (
        <div className="flex flex-wrap items-center gap-3">
          {getSearchText && (
            <div className="relative min-w-[220px] flex-1 max-w-sm">
              <Search
                className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-500"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="w-full rounded-md border border-slate-300 bg-white py-1.5 pr-3 pl-9 text-sm text-slate-900"
              />
            </div>
          )}
          {filters}
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-md border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900">
          {error}
        </p>
      )}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-100 text-xs font-semibold uppercase tracking-wide text-slate-700">
            <tr>
              {columns.map((col) => {
                const ariaSort = !col.sortValue
                  ? undefined
                  : sortKey === col.key
                    ? sortAsc
                      ? 'ascending'
                      : 'descending'
                    : 'none';
                return (
                  <th key={col.key} scope="col" aria-sort={ariaSort} className="px-4 py-3">
                    {col.sortValue ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className="inline-flex items-center gap-1 hover:text-blue-900"
                      >
                        <span>{col.label}</span>
                        {sortKey === col.key ? (
                          <span aria-hidden="true">{sortAsc ? '▲' : '▼'}</span>
                        ) : (
                          <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      col.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 bg-white">
            {loading ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-6 text-center text-slate-600">
                  Caricamento in corso...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-6 text-center text-slate-600">
                  {emptyText}
                </td>
              </tr>
            ) : (
              filtered.map((row, idx) => (
                <tr key={getRowKey ? getRowKey(row, idx) : idx} className="hover:bg-slate-50">
                  {columns.map((col) => (
                    <td key={col.key} className="px-4 py-3 align-top text-slate-800">
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
