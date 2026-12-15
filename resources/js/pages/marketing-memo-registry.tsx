import { useRef, useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, Copy, FilePlus2, FileText, Laptop, Pencil, Search } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { post, type AppData } from '@/lib/auth';
import '../../css/marketing-memo-registry.css';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export function memoUrl(data: AppData, query: Record<string, string>) {
  const url = new URL(data.urls.marketingCreate, window.location.href);
  url.search = new URLSearchParams(query).toString();
  return url.toString();
}

export default function MarketingMemoRegistry({ data }: { data: AppData }) {
  const registry = data.memoRegistry!;
  const sort = data.memoSort ?? 'updated';
  const statuses = data.memoStatuses!;
  const author = data.user?.name ?? '';
  const initials = author.trim().split(/\s+/).slice(0, 2)
    .map(word => Array.from(word)[0]).join('').toLocaleUpperCase();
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
  const [showDrafts, setShowDrafts] = useState(false);
  const [editing, setEditing] = useState<{ id: number; action: EditAction } | null>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<MemoStatus>('draft');
  const [tags, setTags] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const renameTrigger = useRef<HTMLButtonElement>(null);
  const searchQuery = data.memoSearch ?? '';
  const count = registry.total.toLocaleString();

  function editMemo(memo: RegistryMemo, action: EditAction, trigger: HTMLButtonElement) {
    editButton.current = trigger;
    setError('');
    setTitle(memo.title);
    setStatus(memo.status);
    setTags((memo.tags ?? []).join(', '));
    setEditing({ id: memo.id, action });
  }

  async function change(id: number, action: EditAction | 'duplicate') {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await post<{ document_id: number }>(`${data.urls.marketingSave}/${id}/${action}`, action === 'rename' ? { title: title.trim() } : {});
      if (action === 'duplicate') window.location.assign(memoUrl(data, { memo: String(result.document_id) }));
      else window.location.reload();
    } catch (failure) {
      setError(failure instanceof RequestError ? Object.values(failure.errors).flat()[0] ?? failure.message
        : failure instanceof Error ? failure.message : 'Could not update this memo.');
      setBusy(false);
    }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    window.location.assign(memoUrl(data, value ? { registry: '1', q: value } : { registry: '1' }));
  }

  return <section className="memo-registry" aria-labelledby="memo-registry-heading">
    <header className="memo-registry-heading">
      <h1 id="memo-registry-heading">Memo Registry</h1>
      <a className="memo-registry-primary" href={data.urls.marketingCreate}><FilePlus2 size={17} aria-hidden="true" /> New memo</a>
    </header>

    <div className={`memo-registry-layout ${drafts.length ? 'memo-registry-with-drafts' : ''}`}>
      <section className="memo-registry-panel" aria-labelledby="memo-registry-saved">
        <header className="memo-registry-toolbar">
          <div>
            <h2 id="memo-registry-saved">Saved memos</h2>
            <p>{count} {registry.total === 1 ? 'memo' : 'memos'}{searchQuery && ` matching “${searchQuery}”`}</p>
          </div>
          <form className="memo-registry-search" onSubmit={search} role="search" aria-label="Saved memos">
            <div><Search size={17} aria-hidden="true" /><input name="q" aria-label="Search memo titles" placeholder="Search memo titles" defaultValue={searchQuery} maxLength={120} /></div>
            <button type="submit" className="memo-registry-button">Search</button>
            {searchQuery && <a className="memo-registry-button" href={memoUrl(data, { registry: '1' })}>Clear</a>}
          </form>
        </header>
        {error && renaming === null && <p className="memo-registry-error" role="alert">{error}</p>}
        {registry.data.length ? <table className="memo-registry-table" aria-labelledby="memo-registry-saved">
          <thead><tr><th scope="col">Memo title</th><th className="memo-registry-updated" scope="col">Last updated</th><th scope="col">Actions</th></tr></thead>
          <tbody>{registry.data.map(memo => {
            const updated = dateFormat.format(new Date(memo.updated_at));
            return <tr key={memo.id}>
              <td>
                <a className="memo-registry-title" href={memoUrl(data, { memo: String(memo.id) })}>
                  <span className="memo-registry-icon"><FileText size={17} aria-hidden="true" /></span>
                  <span>{memo.title}<time className="memo-registry-compact-date" dateTime={memo.updated_at}>{updated}</time></span>
                </a>
              </td>
              <td className="memo-registry-updated"><time dateTime={memo.updated_at}>{updated}</time></td>
              <td><div className="memo-registry-actions">
                <button className="memo-registry-button" type="button" disabled={busy} aria-label={`Rename ${memo.title}`} title="Rename"
                  onClick={event => { renameTrigger.current = event.currentTarget; setError(''); setRenaming(memo.id); setTitle(memo.title); }}>
                  <Pencil size={15} aria-hidden="true" /><span>Rename</span>
                </button>
                <button className="memo-registry-button" type="button" disabled={busy} aria-label={`Duplicate ${memo.title}`} title="Duplicate" onClick={() => void change(memo.id, 'duplicate')}>
                  <Copy size={15} aria-hidden="true" /><span>Duplicate</span>
                </button>
              </div></td>
            </tr>;
          })}</tbody>
        </table> : <div className="memo-registry-empty">
          <span className="memo-registry-icon">{searchQuery ? <Search size={19} aria-hidden="true" /> : <FileText size={19} aria-hidden="true" />}</span>
          <div><h3>{searchQuery ? 'No matching memos' : 'No saved memos yet'}</h3>
            <p>{searchQuery ? 'Try another title or clear the search.' : 'Memos appear here once you save them.'}</p></div>
        </div>}
        {(registry.prev_page_url || registry.next_page_url) && <footer className="memo-registry-pagination">
          <p>{registry.from !== null ? `${registry.from}–${registry.to} of ${count}` : `${count} memos`}</p>
          <nav aria-label="Memo pages">
            {registry.prev_page_url && <a className="memo-registry-button" href={registry.prev_page_url}><ChevronLeft size={16} aria-hidden="true" /> Previous</a>}
            {registry.next_page_url && <a className="memo-registry-button" href={registry.next_page_url}>Next <ChevronRight size={16} aria-hidden="true" /></a>}
          </nav>
        </footer>}
      </section>
      {drafts.length > 0 && <section className="memo-registry-panel memo-registry-drafts" aria-labelledby="memo-registry-drafts">
        <header><Laptop size={18} aria-hidden="true" /><h2 id="memo-registry-drafts">Drafts on this device</h2></header>
        <ul>{drafts.map(draft => <li key={draft.id}>
          <a href={memoUrl(data, /^\d+$/.test(draft.id) ? { memo: draft.id } : { fresh: '1', draft: draft.id })}>
            <span>{draft.title}</span><ChevronRight size={16} aria-hidden="true" />
          </a>
        </li>)}</ul>
      </section>}
    </div>

    <Dialog open={renaming !== null} onOpenChange={open => { if (!open && !busy) { setRenaming(null); setError(''); } }}>
      <DialogContent className="memo-registry-dialog" aria-describedby={undefined}
        onEscapeKeyDown={event => { if (busy) event.preventDefault(); }}
        onInteractOutside={event => { if (busy) event.preventDefault(); }}
        onCloseAutoFocus={event => { event.preventDefault(); renameTrigger.current?.focus(); }}>
        <DialogTitle>Rename memo</DialogTitle>
        <form onSubmit={event => { event.preventDefault(); if (renaming !== null && title.trim()) void change(renaming, 'rename'); }}>
          <label>Memo title<input autoFocus value={title} onChange={event => setTitle(event.target.value)} required maxLength={255} /></label>
          {error && <p className="memo-registry-error" role="alert">{error}</p>}
          <div className="memo-registry-actions">
            <button className="memo-registry-button" type="button" disabled={busy} onClick={() => { setRenaming(null); setError(''); }}>Cancel</button>
            <button className="memo-registry-primary" type="submit" disabled={busy || !title.trim()}>{busy ? 'Saving…' : 'Save name'}</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  </section>;
}
