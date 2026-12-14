import { useState, type FormEvent } from 'react';
import { post, type AppData } from '@/lib/auth';

export function memoUrl(data: AppData, query: Record<string, string>) {
  const url = new URL(data.urls.marketingCreate, window.location.href);
  url.search = new URLSearchParams(query).toString();
  return url.toString();
}

export default function MarketingMemoRegistry({ data }: { data: AppData }) {
  const registry = data.memoRegistry!;
  const [drafts] = useState(() => {
    const prefix = `marketing-memo:${data.user?.email ?? ''}:`;
    const entries: { id: string; title: string }[] = [];
    try {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(prefix)) continue;
        const id = key.slice(prefix.length);
        const draft = JSON.parse(localStorage.getItem(key) ?? 'null');
        if (typeof draft?.title === 'string') entries.push({ id, title: draft.title || 'Untitled memo' });
      }
    } catch {
      return entries;
    }
    return entries;
  });
  const [renaming, setRenaming] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function change(id: number, action: 'rename' | 'duplicate') {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await post<{ document_id: number }>(`${data.urls.marketingSave}/${id}/${action}`, action === 'rename' ? { title } : {});
      if (action === 'duplicate') window.location.assign(memoUrl(data, { memo: String(result.document_id) }));
      else window.location.reload();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not update this memo.');
      setBusy(false);
    }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    window.location.assign(memoUrl(data, { registry: '1', q: value }));
  }

  return <section className="memo-registry">
    <header><h1>Memo Registry</h1><a className="memo-save-button" href={data.urls.marketingCreate}>New memo</a></header>
    <form onSubmit={search} role="search">
      <input name="q" aria-label="Search memo titles" placeholder="Search memo titles" defaultValue={data.memoSearch} maxLength={120} />
      <button type="submit" className="memo-appbar-button">Search</button>
      {data.memoSearch && <a href={memoUrl(data, { registry: '1' })}>Clear</a>}
    </form>
    {error && <p role="alert">{error}</p>}
    {drafts.length > 0 && <section className="memo-local-drafts" aria-label="Drafts on this device">
      <h2>Drafts on this device</h2>
      <ul>{drafts.map(draft => <li key={draft.id}><a href={memoUrl(data, /^\d+$/.test(draft.id)
        ? { memo: draft.id } : { fresh: '1', draft: draft.id })}>{draft.title}</a></li>)}</ul>
    </section>}
    {registry.data.length === 0 && <p>{data.memoSearch ? 'No memos match your search.' : 'Your saved memos will appear here.'}</p>}
    <ul>{registry.data.map(memo => <li key={memo.id}>
      {renaming === memo.id ? <form onSubmit={event => { event.preventDefault(); void change(memo.id, 'rename'); }}>
        <input aria-label="New memo title" autoFocus value={title} onChange={event => setTitle(event.target.value)} required maxLength={255} />
        <button className="memo-save-button" disabled={busy}>Save name</button>
        <button className="memo-appbar-button" type="button" disabled={busy} onClick={() => setRenaming(null)}>Cancel</button>
      </form> : <>
        <div><a href={memoUrl(data, { memo: String(memo.id) })}>{memo.title}</a>
          <small>Updated {new Date(memo.updated_at).toLocaleString()}</small></div>
        <div className="memo-registry-actions">
          <button className="memo-appbar-button" type="button" disabled={busy} onClick={() => { setRenaming(memo.id); setTitle(memo.title); }}>Rename</button>
          <button className="memo-appbar-button" type="button" disabled={busy} onClick={() => void change(memo.id, 'duplicate')}>Duplicate</button>
        </div>
      </>}
    </li>)}</ul>
    <nav aria-label="Memo pages">
      {registry.prev_page_url && <a href={registry.prev_page_url}>Previous</a>}
      {registry.next_page_url && <a href={registry.next_page_url}>Next</a>}
    </nav>
  </section>;
}
