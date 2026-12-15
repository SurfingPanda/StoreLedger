import { useRef, useState, type FormEvent } from 'react';
import { ArrowDownUp, ChevronLeft, ChevronRight, Ellipsis, FileText, Plus, Search, X } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { post, RequestError, type AppData, type MemoStatus, type RegistryMemo } from '@/lib/auth';
import '../../css/marketing-memo-registry.css';

const updatedDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
type EditAction = 'rename' | 'details';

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
  const registryQuery = { registry: '1', q: data.memoSearch ?? '', sort, per_page: String(registry.per_page) };
  const page = Math.min(registry.current_page, registry.last_page);
  const pages = [...new Set([1, page - 1, page, page + 1, registry.last_page])]
    .filter(number => number >= 1 && number <= registry.last_page).sort((a, b) => a - b);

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
      const fields = action === 'rename' ? { title: title.trim() }
        : action === 'details' ? { status, tags: tags.split(',').map(tag => tag.trim()).filter(Boolean) } : {};
      const result = await post<{ document_id: number }>(`${data.urls.marketingSave}/${id}/${action}`, fields);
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
    window.location.assign(memoUrl(data, { ...registryQuery, q: value }));
  }

  return <section className="memo-registry">
    <header className="memo-registry-header">
      <div>
        <h1>Memo Registry</h1>
        <p>{showDrafts ? `${drafts.length} ${drafts.length === 1 ? 'draft' : 'drafts'} on this device`
          : `${registry.total} ${data.memoSearch ? 'matching' : 'saved'} ${registry.total === 1 ? 'memo' : 'memos'}`}</p>
      </div>
      <div className="memo-registry-toolbar">
        {!showDrafts && <>
          <form className="memo-registry-search" onSubmit={search} role="search">
            <button type="submit" aria-label="Search" title="Search"><Search size={16} aria-hidden="true" /></button>
            <input name="q" inputMode="search" aria-label="Search memo titles" placeholder="Search memo titles…" defaultValue={data.memoSearch} maxLength={120} />
            {data.memoSearch && <a href={memoUrl(data, { ...registryQuery, q: '' })} aria-label="Clear search" title="Clear search"><X size={15} aria-hidden="true" /></a>}
          </form>
          <label className="memo-registry-sort">
            <ArrowDownUp size={15} aria-hidden="true" />
            <select aria-label="Sort memos" value={sort} onChange={event => window.location.assign(memoUrl(data, { ...registryQuery, sort: event.target.value }))}>
              <option value="updated">Last updated</option>
              <option value="oldest">Oldest updated</option>
              <option value="title">Title A–Z</option>
            </select>
          </label>
        </>}
        <a className="memo-save-button" href={data.urls.marketingCreate}><Plus size={16} aria-hidden="true" /> New memo</a>
      </div>
    </header>

    {drafts.length > 0 && <div className="memo-registry-tabs" role="group" aria-label="Memo source">
      <button type="button" aria-pressed={!showDrafts} onClick={() => setShowDrafts(false)}>Saved memos</button>
      <button type="button" aria-pressed={showDrafts} onClick={() => setShowDrafts(true)}>Drafts on this device</button>
    </div>}
    {error && editing === null && <p className="memo-registry-error" role="alert">{error}</p>}

    {showDrafts ? <div className="memo-registry-card">
      <ul className="memo-local-drafts">{drafts.map(draft => <li key={draft.id}>
        <a href={memoUrl(data, /^\d+$/.test(draft.id) ? { memo: draft.id } : { fresh: '1', draft: draft.id })}>
          <FileText size={16} aria-hidden="true" /> {draft.title}
        </a>
      </li>)}</ul>
    </div> : <div className="memo-registry-card">
      <div className="memo-registry-scroll" tabIndex={0} role="region" aria-label="Saved memos">
        <table className="memo-registry-table">
          <thead><tr>
            <th scope="col">Title</th><th scope="col">Status</th><th scope="col">Tags</th>
            <th scope="col">Last Updated</th><th scope="col">Author</th><th scope="col">Actions</th>
          </tr></thead>
          <tbody>
            {registry.data.map(memo => <tr key={memo.id}>
              <th scope="row"><a href={memoUrl(data, { memo: String(memo.id) })}>{memo.title}</a></th>
              <td><span className="memo-registry-status" data-status={memo.status}>{statuses[memo.status]}</span></td>
              <td>{memo.tags?.length ? <ul className="memo-registry-tags" aria-label="Memo tags">
                {memo.tags.map(tag => <li key={tag}>{tag}</li>)}
              </ul> : <span className="memo-registry-dash">—</span>}</td>
              <td><time dateTime={memo.updated_at}>{updatedDate.format(new Date(memo.updated_at))}</time></td>
              <td><span className="memo-registry-author" title={author}>
                <span className="memo-registry-avatar" aria-hidden="true">{initials}</span><span className="sr-only">{author}</span>
              </span></td>
              <td><div className="memo-registry-actions">
                <button className="memo-appbar-button" type="button" aria-label={`Rename ${memo.title}`} disabled={busy}
                  onClick={event => editMemo(memo, 'rename', event.currentTarget)}>Rename</button>
                <button className="memo-appbar-button" type="button" aria-label={`Duplicate ${memo.title}`} disabled={busy} onClick={() => void change(memo.id, 'duplicate')}>Duplicate</button>
                <button className="memo-appbar-button memo-registry-more" type="button" aria-haspopup="dialog" title="Edit memo details"
                  aria-label={`Edit status and tags for ${memo.title}`} disabled={busy}
                  onClick={event => editMemo(memo, 'details', event.currentTarget)}><Ellipsis size={16} aria-hidden="true" /></button>
              </div></td>
            </tr>)}
            {!registry.data.length && <tr><td colSpan={6}>
              <div className="memo-registry-empty"><FileText size={24} aria-hidden="true" />
                <p>{registry.total > 0 ? 'No memos on this page.' : data.memoSearch ? 'No memos match your search.' : 'Your saved memos will appear here.'}</p>
              </div>
            </td></tr>}
          </tbody>
        </table>
      </div>
      {registry.total > 0 && <footer className="memo-registry-footer">
        <span>{registry.from !== null && registry.to !== null
          ? `Showing ${registry.from}–${registry.to} of ${registry.total}` : `${registry.total} memos`}</span>
        {registry.last_page > 1 && <nav className="memo-registry-pages" aria-label="Memo pages">
          {registry.prev_page_url && <a href={registry.prev_page_url} aria-label="Previous page"><ChevronLeft size={15} aria-hidden="true" /></a>}
          {pages.map((number, index) => <span key={number}>
            {index > 0 && number - pages[index - 1] > 1 && <span className="memo-registry-page-gap" aria-hidden="true">…</span>}
            <a href={memoUrl(data, { ...registryQuery, page: String(number) })} aria-current={number === registry.current_page ? 'page' : undefined}>
              {number}
            </a>
          </span>)}
          {registry.next_page_url && <a href={registry.next_page_url} aria-label="Next page"><ChevronRight size={15} aria-hidden="true" /></a>}
        </nav>}
        <select aria-label="Rows per page" value={registry.per_page} onChange={event => window.location.assign(memoUrl(data, { ...registryQuery, per_page: event.target.value }))}>
          {[10, 25, 50].map(count => <option key={count} value={count}>Show {count} rows</option>)}
        </select>
      </footer>}
    </div>}

    <Dialog open={editing !== null} onOpenChange={open => { if (!open && !busy) setEditing(null); }}>
      {editing && <DialogContent className="memo-registry-edit" showClose={false} aria-describedby={undefined}
        onCloseAutoFocus={event => { event.preventDefault(); editButton.current?.focus(); }}
        onEscapeKeyDown={event => { if (busy) event.preventDefault(); }} onInteractOutside={event => { if (busy) event.preventDefault(); }}>
        <DialogTitle>{editing.action === 'rename' ? 'Rename memo' : 'Edit memo details'}</DialogTitle>
        <form onSubmit={event => { event.preventDefault(); void change(editing.id, editing.action); }}>
          {editing.action === 'rename'
            ? <label>Title<input autoFocus value={title} onChange={event => setTitle(event.target.value)} required maxLength={255} /></label>
            : <>
              <label>Status<select autoFocus value={status} onChange={event => setStatus(event.target.value as MemoStatus)}>
                {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select></label>
              <label>Tags<input value={tags} onChange={event => setTags(event.target.value)} maxLength={340} aria-describedby="memo-tags-hint" /></label>
              <p id="memo-tags-hint" className="memo-registry-field-hint">Separate up to 10 tags with commas.</p>
            </>}
          {error && <p className="memo-registry-error" role="alert">{error}</p>}
          <div className="memo-registry-actions">
            <button className="memo-appbar-button" type="button" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
            <button className="memo-save-button" type="submit" disabled={busy || (editing.action === 'rename' && !title.trim())}>
              {busy ? 'Saving…' : editing.action === 'rename' ? 'Save name' : 'Save details'}
            </button>
          </div>
        </form>
      </DialogContent>}
    </Dialog>
  </section>;
}
