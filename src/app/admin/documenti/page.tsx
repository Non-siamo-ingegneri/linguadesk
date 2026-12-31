'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';

interface DocRow {
  id_documento: number;
  nome_file: string;
  tipo_ruolo: string;
  caricato_da: string;
  hash_sha256: string;
  dimensione_byte: number;
  data_upload: string;
  incarico: { id_incarico: number; titolo: string };
}

export default function AdminDocumentiPage() {
  const [rows, setRows] = useState<DocRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [ruoloFilter, setRuoloFilter] = useState('');

  const load = () => {
    setLoading(true);
    fetch('/api/documents')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setRows(j.documents ?? []))
      .catch(() => setError('Errore caricamento archivio documenti.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  async function removeDraft(id: number) {
    if (!confirm('Eliminare fisicamente (DP) questa bozza temporanea?')) return;
    setError(null);
    setMsg(null);
    try {
      const res = await fetch(`/api/documents/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? 'Eliminazione non consentita');
      else {
        setMsg('Bozza eliminata.');
        load();
      }
    } catch {
      setError('Errore di rete.');
    }
  }

  const visibleRows = ruoloFilter ? rows.filter((r) => r.tipo_ruolo === ruoloFilter) : rows;

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Archivio Documenti Cifrati</h1>
      {msg && <p role="status" aria-live="polite" className="rounded border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">{msg}</p>}
      <SimpleTable
        rows={visibleRows}
        loading={loading}
        error={error}
        getRowKey={(r) => r.id_documento}
        searchPlaceholder="Cerca documento o incarico..."
        getSearchText={(r) => `${r.nome_file} ${r.incarico.titolo} ${r.tipo_ruolo}`}
        filters={
          <select aria-label="Filtra ruolo documento" value={ruoloFilter} onChange={(e) => setRuoloFilter(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm">
            <option value="">Tutti i ruoli</option>
            <option value="sorgente">sorgente</option>
            <option value="tradotto">tradotto</option>
            <option value="bozza">bozza</option>
            <option value="allegato">allegato</option>
          </select>
        }
        columns={[
          { key: 'file', label: 'File', sortValue: (r) => r.nome_file, render: (r) => r.nome_file },
          {
            key: 'inc',
            label: 'Incarico',
            sortValue: (r) => r.incarico.titolo,
            render: (r) => (
              <Link href={`/admin/incarichi/${r.incarico.id_incarico}`} className="font-semibold text-blue-900 underline">
                {r.incarico.titolo}
              </Link>
            ),
          },
          { key: 'ruolo', label: 'Ruolo', sortValue: (r) => r.tipo_ruolo, render: (r) => <StatusBadge value={r.tipo_ruolo} /> },
          { key: 'meta', label: 'Uploader / Data', sortValue: (r) => r.data_upload, render: (r) => `${r.caricato_da} · ${r.dimensione_byte} B · ${new Date(r.data_upload).toLocaleDateString('it-IT')}` },
          { key: 'hash', label: 'SHA-256', render: (r) => <code className="text-xs">{r.hash_sha256.slice(0, 14)}…</code> },
          {
            key: 'az',
            label: 'Azioni',
            render: (r) => (
              <div className="flex gap-3 text-xs font-semibold">
                <a href={`/api/documents/${r.id_documento}/download`} className="text-blue-900 underline">
                  Scarica
                </a>
                {r.tipo_ruolo === 'bozza' && (
                  <button type="button" onClick={() => removeDraft(r.id_documento)} className="text-rose-800 underline">
                    Elimina bozza (DP)
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />
    </section>
  );
}
