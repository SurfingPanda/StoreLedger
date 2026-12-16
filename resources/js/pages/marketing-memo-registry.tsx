import { useRef, useState, type FormEvent } from 'react';
import { ArrowDownUp, ChevronDown, ChevronLeft, ChevronRight, Tags, Copy, Ellipsis, FileText, FolderOpen, Laptop, Pencil, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { post, RequestError, type AppData, type RegistryMemo } from '@/lib/auth';
import '../../css/marketing-memo-registry.css';

const updatedDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const updatedTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

type MemoAction = 'rename' | 'details' | 'publish';
const dialogTitles = { rename: 'Rename memo', details: 'Edit tags', publish: 'Publish memo' };
const submitLabels = { rename: 'Save name', details: 'Save tags', publish: 'Approve' };

export function memoUrl(data: AppData, query: Record<string, string>) {
  const url = new URL(data.urls.marketingCreate, window.location.href);
  url.search = new URLSearchParams(query).toString();
  return url.toString();
}

export default function MarketingMemoRegistry({ data }: { data: AppData }) {
  const registry = data.memoRegistry!;
  const sort = data.memoSort ?? 'updated';
  const statusFilter = data.memoStatusFilter ?? '';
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
  const [editing, setEditing] = useState<{ memo: RegistryMemo; action: MemoAction } | null>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const registryQuery = { registry: '1', q: data.memoSearch ?? '', status: statusFilter, sort, per_page: String(registry.per_page) };
  const filtered = Boolean(data.memoSearch || statusFilter);
  const createUrl = memoUrl(data, { fresh: '1' });
  const resetUrl = memoUrl(data, { ...registryQuery, q: '', status: '' });
  const page = Math.min(registry.current_page, registry.last_page);
  const pages = [...new Set([1, page - 1, page, page + 1, registry.last_page])]
    .filter(number => number >= 1 && number <= registry.last_page).sort((a, b) => a - b);

  function openDialog(memo: RegistryMemo, action: MemoAction, button: HTMLButtonElement) {
    const menu = button.closest<HTMLElement>('.memo-action-menu');
    editButton.current = menu ? menu.previousElementSibling as HTMLButtonElement : button;
    menu?.hidePopover();
    setError('');
    setValue(action === 'details' ? (memo.tags ?? []).join(', ') : memo.title);
    setEditing({ memo, action });
  }

  function closeDialog() {
    if (busy) return;
    setEditing(null);
    setError('');
  }

  async function change(id: number, action: MemoAction | 'duplicate') {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const fields = action === 'rename' ? { title: value.trim() }
        : action === 'details' ? { tags: value.split(',').map(tag => tag.trim()).filter(Boolean) } : {};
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
    const fields = new FormData(event.currentTarget);
    window.location.assign(memoUrl(data, {
      ...registryQuery,
      q: String(fields.get('q') ?? '').trim(),
      status: String(fields.get('status') ?? ''),
      sort: String(fields.get('sort') ?? sort),
    }));
  }

  return <section className="memo-registry">
    <header className="memo-registry-header">
      <div className="memo-registry-heading">
        <span className="memo-registry-heading-icon"><FolderOpen size={25} aria-hidden="true" /></span>
        <div>
          <h1>Memo Registry</h1>
          <p>{showDrafts ? `${drafts.length} ${drafts.length === 1 ? 'draft' : 'drafts'} on this device`
            : `${registry.total} ${filtered ? 'matching' : 'saved'} ${registry.total === 1 ? 'memo' : 'memos'}`}</p>
        </div>
      </div>
      <a className="memo-registry-create memo-save-button" href={createUrl}><Plus size={18} aria-hidden="true" /> New memo</a>
    </header>

    {error && editing === null && <p className="memo-registry-error" role="alert">{error}</p>}

    <div className="memo-registry-card">
      <div className="memo-registry-tabs" role="group" aria-label="Memo source">
        <button type="button" aria-pressed={!showDrafts} onClick={() => setShowDrafts(false)}><FileText size={16} aria-hidden="true" /> Saved memos</button>
        <button type="button" aria-pressed={showDrafts} onClick={() => setShowDrafts(true)}><Laptop size={16} aria-hidden="true" /> Device drafts <span className="memo-registry-count">{drafts.length}</span></button>
      </div>

      {showDrafts ? (drafts.length > 0 ? <ul className="memo-local-drafts">{drafts.map(draft => <li key={draft.id}>
        <a href={memoUrl(data, /^\d+$/.test(draft.id) ? { memo: draft.id } : { fresh: '1', draft: draft.id })}>
          <span className="memo-registry-file"><FileText size={16} aria-hidden="true" /></span>
          <span>{draft.title}</span><ChevronRight size={16} className="memo-registry-draft-arrow" aria-hidden="true" />
        </a>
      </li>)}</ul> : <div className="memo-registry-empty">
        <span className="memo-registry-heading-icon"><Laptop size={23} aria-hidden="true" /></span>
        <p>No drafts on this device</p>
        <span>Drafts from this browser appear here.</span>
      </div>) : <>
        <form className="memo-registry-toolbar" onSubmit={search} role="search" aria-label="Find saved memos">
          <div className="memo-registry-search">
            <button type="submit" aria-label="Search" title="Search"><Search size={17} aria-hidden="true" /></button>
            <input name="q" inputMode="search" aria-label="Search memo titles" placeholder="Search memo titles…" defaultValue={data.memoSearch} maxLength={120} />
            {data.memoSearch && <a href={memoUrl(data, { ...registryQuery, q: '' })} aria-label="Clear search" title="Clear search"><X size={15} aria-hidden="true" /></a>}
          </div>
          <label className="memo-registry-select">
            <SlidersHorizontal size={15} aria-hidden="true" />
            <select name="status" aria-label="Filter by status" defaultValue={statusFilter} onChange={event => event.currentTarget.form?.requestSubmit()}>
              <option value="">All statuses</option>
              {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <ChevronDown size={14} aria-hidden="true" />
          </label>
          <label className="memo-registry-select">
            <ArrowDownUp size={15} aria-hidden="true" />
            <select name="sort" aria-label="Sort memos" defaultValue={sort} onChange={event => event.currentTarget.form?.requestSubmit()}>
              <option value="updated">Newest updated</option>
              <option value="oldest">Oldest updated</option>
              <option value="title">Title A–Z</option>
            </select>
            <ChevronDown size={14} aria-hidden="true" />
          </label>
          {filtered && <a className="memo-registry-reset" href={resetUrl}>Clear filters</a>}
        </form>

        {registry.data.length > 0 ? <div className="memo-registry-scroll">
          <table className="memo-registry-table" aria-label="Saved memos" role="table">
            <thead role="rowgroup"><tr role="row">
              <th scope="col" role="columnheader" aria-sort={sort === 'title' ? 'ascending' : undefined}>Memo title</th>
              <th scope="col" role="columnheader">Status</th><th scope="col" role="columnheader">Tags</th>
              <th scope="col" role="columnheader" aria-sort={sort === 'title' ? undefined : sort === 'oldest' ? 'ascending' : 'descending'}>Last updated</th>
              <th scope="col" role="columnheader">Author</th><th scope="col" role="columnheader">Actions</th>
            </tr></thead>
            <tbody role="rowgroup">
              {registry.data.map(memo => <tr key={memo.id} role="row">
                <th scope="row" role="rowheader"><a className="memo-registry-title" href={memoUrl(data, { memo: String(memo.id) })}>
                  <span className="memo-registry-file"><FileText size={16} aria-hidden="true" /></span><span>{memo.title}</span>
                </a></th>
                <td role="cell" className="memo-registry-status-cell"><span className="memo-registry-status" data-status={memo.status}>{statuses[memo.status]}</span></td>
                <td role="cell" className="memo-registry-tags-cell" data-empty={!memo.tags?.length}>{memo.tags?.length ? <ul className="memo-registry-tags" aria-label="Memo tags">
                  {memo.tags.map(tag => <li key={tag}>{tag}</li>)}
                </ul> : <span className="memo-registry-dash" aria-label="No tags">—</span>}</td>
                <td role="cell" className="memo-registry-updated"><time dateTime={memo.updated_at}>
                  <span>{updatedDate.format(new Date(memo.updated_at))}</span><span>{updatedTime.format(new Date(memo.updated_at))}</span>
                </time></td>
                <td role="cell" className="memo-registry-author-cell"><span className="memo-registry-author">
                  <span className="memo-registry-avatar" aria-hidden="true">{initials}</span><span>{author}</span>
                </span></td>
                <td role="cell" className="memo-registry-action-cell"><div className="memo-registry-actions">
                  {memo.status !== 'published' && <button type="button" className="memo-publish" disabled={busy}
                    aria-label={`Publish ${memo.title}`} aria-haspopup="dialog" onClick={event => openDialog(memo, 'publish', event.currentTarget)}>
                    Publish
                  </button>}
                  <button type="button" title="More actions" aria-label={`More actions for ${memo.title}`}
                    popoverTarget={`memo-actions-${memo.id}`} disabled={busy}><Ellipsis size={18} aria-hidden="true" /></button>
                  <div popover="auto" id={`memo-actions-${memo.id}`} className="memo-action-menu"
                    onBeforeToggle={event => {
                      if (event.newState !== 'open') return;
                      const menu = event.currentTarget;
                      const rect = menu.previousElementSibling!.getBoundingClientRect();
                      menu.style.right = Math.max(4, window.innerWidth - rect.right) + 'px';
                      menu.style.top = (rect.bottom + 140 <= window.innerHeight ? rect.bottom + 4 : Math.max(4, rect.top - 136)) + 'px';
                    }}>
                    <button type="button" aria-haspopup="dialog" disabled={busy}
                      onClick={event => openDialog(memo, 'rename', event.currentTarget)}><Pencil size={15} aria-hidden="true" />Rename</button>
                    <button type="button" aria-haspopup="dialog" disabled={busy}
                      onClick={event => openDialog(memo, 'details', event.currentTarget)}><Tags size={15} aria-hidden="true" />Edit tags</button>
                    <button type="button" disabled={busy} onClick={event => {
                      event.currentTarget.parentElement!.hidePopover();
                      void change(memo.id, 'duplicate');
                    }}><Copy size={15} aria-hidden="true" />Duplicate</button>
                  </div>
                </div></td>
              </tr>)}
            </tbody>
          </table>
        </div> : <div className="memo-registry-empty">
          <span className="memo-registry-heading-icon">{filtered ? <Search size={23} aria-hidden="true" /> : <FileText size={23} aria-hidden="true" />}</span>
          <p>{registry.total > 0 ? 'No memos on this page' : filtered ? 'No matching memos' : 'No saved memos yet'}</p>
          {registry.total > 0 ? <a href={memoUrl(data, registryQuery)}>Back to first page</a>
            : filtered ? <span>Try another title or status.</span> : <a href={createUrl}>Create your first memo</a>}
        </div>}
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
      </>}
    </div>

    <Dialog open={editing !== null} onOpenChange={open => { if (!open) closeDialog(); }}>
      {editing && <DialogContent className="memo-registry-edit" showClose={false} aria-describedby={undefined}
        onCloseAutoFocus={event => { event.preventDefault(); editButton.current?.focus(); }}
        onEscapeKeyDown={event => { if (busy) event.preventDefault(); }} onInteractOutside={event => { if (busy) event.preventDefault(); }}>
        <DialogTitle>{dialogTitles[editing.action]}</DialogTitle>
        <form onSubmit={event => { event.preventDefault(); void change(editing.memo.id, editing.action); }}>
          {editing.action === 'publish' && <p>Are you sure you want to publish “{editing.memo.title}”?</p>}
          {editing.action === 'rename' && <label>Title<input autoFocus value={value} onChange={event => setValue(event.target.value)} required maxLength={255} /></label>}
          {editing.action === 'details' && <>
            <label>Tags<input autoFocus value={value} onChange={event => setValue(event.target.value)} maxLength={340} aria-describedby="memo-tags-hint" /></label>
            <p id="memo-tags-hint" className="memo-registry-field-hint">Separate up to 10 tags with commas.</p>
          </>}
          {error && <p className="memo-registry-error" role="alert">{error}</p>}
          <div className="memo-registry-actions">
            <button className="memo-appbar-button" type="button" disabled={busy} onClick={closeDialog}>
              {editing.action === 'publish' ? 'Decline' : 'Cancel'}
            </button>
            <button className="memo-save-button" type="submit" disabled={busy || (editing.action === 'rename' && !value.trim())}>
              {busy ? 'Saving…' : submitLabels[editing.action]}
            </button>
          </div>
        </form>
      </DialogContent>}
    </Dialog>
  </section>;
}
