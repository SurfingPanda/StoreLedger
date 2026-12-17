import { requestStatusLabel } from '@/lib/request-status';
import { useEffect, useRef, useState } from 'react';
import { Bell, CalendarDays, ChevronLeft, ChevronRight, Clock, FileText, History, Inbox, KeyRound, Receipt, Search, Store, Users, X } from 'lucide-react';
import '../../css/security-audit.css';
import type { AppData } from '@/lib/auth';

type Entry = { id: number; actor_id: number | null; actor_name: string | null; actor_email: string | null; actor_role: string | null; category: string; event: string; outcome: string; module: string | null; module_label: string | null; record_id: number | null; before: Record<string, unknown> | null; after: Record<string, unknown> | null; metadata: Record<string, unknown> | null; occurred_at: string; detail_url: string | null };
type Results = {
  records: { data: Entry[]; current_page: number; last_page: number; total: number; from: number | null; to: number | null };
  summary: { total: number };
};
const pageSizes = [5, 10, 25, 50];
const categories: Record<string, string> = { authentication: 'Password resets', accounts: 'User accounts', notifications: 'Notification recipients', billing: 'Bills & payments', directory: 'Stores & suppliers', marketing: 'Marketing', automation: 'Automation' };
const actions: Record<string, [string, string]> = {
  'memo.created': ['created', 'Memo'], 'memo.updated': ['edited', 'Memo'],
  'memo.published': ['published', 'Memo'], 'memo.unpublished': ['unpublished', 'Memo'],
  'memo.approved': ['approved', 'Memo'], 'activity.created': ['created', 'Calendar activity'],
  'activity.updated': ['edited', 'Calendar activity'], 'activity.deleted': ['deleted', 'Calendar activity'],
  'barcode.created': ['created', 'Barcode'], 'request.deleted': ['deleted', 'Request'],
  'auth.password_reset_completed': ['reset', 'Password'], 'account.password_changed': ['changed', 'Password'],
  'account.created': ['created', 'User account'], 'account.updated': ['edited', 'User account'],
  'notification.recipients_changed': ['edited', 'Notification recipients'],
  'directory.entry_created': ['created', 'Directory entry'], 'directory.entry_updated': ['edited', 'Directory entry'],
  'recurrence.created': ['created', 'Recurring schedule'], 'recurrence.updated': ['edited', 'Recurring schedule'],
  'payment.recorded': ['recorded', 'Payment'], 'request.created': ['created', 'Request'],
  'request.updated': ['edited', 'Request'], 'request.reopened': ['reopened', 'Request'],
  'request.returned': ['returned for revision', 'Request'], 'request.resubmitted': ['resubmitted', 'Request'],
  'request.statement_added': ['added', 'Statement'], 'voucher.resubmitted': ['resubmitted', 'Voucher'],
  'request.cancelled': ['cancelled', 'Request'], 'request.marked_paid': ['marked as paid', 'Request'],
  'voucher.processed': ['processed', 'Voucher'],
};
const date = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium' });
const time = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit' });
const icons: Record<string, typeof Clock> = {
  accounts: Users, authentication: KeyRound, marketing: FileText, billing: Receipt,
  notifications: Bell, directory: Store, automation: CalendarDays,
};
const fieldNames: Record<string, string> = {
  is_active: 'Account status', active: 'Status', role: 'Role', name: 'Name', email: 'Email',
  assigned_rso_id: 'Assigned RSO', due_date: 'Due date', paid_on: 'Payment date', memo_number: 'Memo number',
};
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const roleName = (role: string) => ['it', 'rso'].includes(role.toLowerCase()) ? role.toUpperCase() : capitalize(role.replaceAll('_', ' '));

function displayValue(key: string, value: unknown, module: string | null): string {
  if (value == null || value === '') return 'None';
  if (key === 'status' && typeof value === 'string') return capitalize(requestStatusLabel(value, module));
  if (key === 'role') return roleName(String(value));
  if (key === 'is_active' || key === 'active') return [true, 1, '1', 'true'].includes(value as string | number | boolean) ? 'Active' : 'Inactive';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.map(item => displayValue(key, item, module)).join(', ') || 'None';
  if (typeof value === 'object') return Object.values(value).map(item => displayValue(key, item, module)).join(', ');
  return String(value);
}

function changesFor(row: Entry) {
  const created = row.event === 'account.created';
  const keys = new Set([...(created ? ['name', 'email', 'role'] : []), ...Object.keys(row.before ?? {}), ...Object.keys(row.after ?? {})]);
  return [...keys]
    .filter(key => !['id', 'workflow_version'].includes(key) && !(created && key === 'is_active'))
    .map(key => ({
      key,
      label: fieldNames[key] ?? capitalize(key.replaceAll('_', ' ')),
      before: displayValue(key, row.before?.[key], row.module),
      after: displayValue(key, row.after?.[key], row.module),
      hasBefore: row.before != null && key in row.before,
      hasAfter: row.after != null && key in row.after,
    }))
    .filter(change => change.before !== change.after);
}

function LogItem({ row }: { row: Entry }) {
  const name = row.actor_name || row.actor_email || (row.metadata?.source === 'console' ? 'System' : 'Guest');
  const [verb, section] = actions[row.event] ?? ['edited', categories[row.category] ?? row.category];
  const Icon = icons[row.category] ?? Clock;
  const stamp = new Date(row.occurred_at);
  const changes = changesFor(row);
  const label = row.module_label && row.record_id ? row.module_label + ' #' + row.record_id : String(row.metadata?.label ?? '');
  const showLabel = label && !changes.some(c => c.after === label || c.before === label);

  return <li className="audit-item">
    <span className="audit-avatar" aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
    <div className="audit-copy">
      <div className="audit-line">
        <div className="audit-action">
          <strong>{name}</strong> {verb}
          <span data-section={row.category}><Icon size={12} aria-hidden="true"/>{section}</span>
          {showLabel && (row.detail_url ? <a href={row.detail_url}>{label}</a> : <b>{label}</b>)}
        </div>
        <time dateTime={row.occurred_at} title="Manila time">{date.format(stamp)} &middot; {time.format(stamp)}</time>
      </div>
      {row.actor_email && row.actor_email !== name && <small>{row.actor_email}</small>}
      {changes.length > 0 && <ul className="audit-diff">
        {changes.map(change => <li key={change.key}>
          <strong>{change.label}:</strong>{' '}
          {change.hasBefore && <span className="audit-old">{change.before}</span>}
          {change.hasBefore && change.hasAfter && <span className="audit-arrow"> &rarr; </span>}
          {change.hasAfter && <span className="audit-new">{change.after}</span>}
        </li>)}
      </ul>}
    </div>
  </li>;
}

function pageNumbers(page: number, last: number) {
  const numbers = [1, page - 1, page, page + 1, last].filter(n => n >= 1 && n <= last);
  return [...new Set(numbers)].flatMap((n, i, all) => i && n > all[i - 1] + 1 ? [null, n] : [n]);
}

export default function SecurityAudit({ data }: { data: AppData }) {
  const [result, setResult] = useState<Results | null>(null);
  const [search, setSearch] = useState('');
  const [section, setSection] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const url = new URL(data.urls.securityAuditRecords);
    url.searchParams.set('page', String(page));
    url.searchParams.set('per_page', String(pageSize));
    url.searchParams.set('category', section);
    if (search.trim()) url.searchParams.set('search', search.trim());
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
        if (!response.ok) throw new Error(response.status === 401 ? 'Your session expired. Refresh to sign in.' : 'Could not load the audit log.');
        const next: Results = await response.json();
        if (controller.signal.aborted) return;
        setResult(next);
        list.current?.scrollTo(0, 0);
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Could not load the audit log.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, search.trim() ? 220 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [data.urls.securityAuditRecords, search, section, page, pageSize, retry]);

  const records = result?.records;
  const current = records?.current_page ?? 1;
  const last = records?.last_page ?? 1;
  return <div className="audit-log">
    <header>
      <div><h1>Audit Log</h1><p>Full history of changes made across the dashboard</p></div>
      {result && !error && <span aria-live="polite">{result.records.total}
        {result.records.total !== result.summary.total && ' of ' + result.summary.total} {result.summary.total === 1 ? 'entry' : 'entries'}
      </span>}
    </header>
    <div className="audit-filters-bar">
      <label><Search size={14} aria-hidden="true"/>
        <input type="search" aria-label="Search by user, section or change" placeholder="Search by user, section, change&hellip;"
          maxLength={150} value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
      </label>
      <select aria-label="Section" value={section} onChange={e => { setSection(e.target.value); setPage(1); }}>
        <option value="all">All Sections</option>
        {Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      {(search || section !== 'all') && <button onClick={() => { setSearch(''); setSection('all'); setPage(1); }}><X size={14}/>Clear</button>}
    </div>
    <section className="audit-card" aria-label="Activity History">
      <h2><History size={18} aria-hidden="true"/>Activity History</h2>
      <div className="audit-list" ref={list} tabIndex={0} aria-label="Audit entries" role="region" aria-busy={loading}>
        {error ? <div className="audit-state" role="alert">{error}<button onClick={() => setRetry(n => n + 1)}>Retry</button></div> :
          loading ? <div className="audit-state" role="status">Loading logs&hellip;</div> :
          records?.data.length ? <ul>{records.data.map(row => <LogItem row={row} key={row.id}/>)}</ul> :
          <div className="audit-state"><Inbox size={32}/><strong>No logs found</strong>Try adjusting the search or filter.</div>}
      </div>
      <footer>
        <span aria-live="polite">{loading ? 'Loading entries…' : error ? 'Entries unavailable' : records?.total
          ? `Showing ${records.from}–${records.to} of ${records.total}` : 'Showing 0 entries'}</span>
        <div className="audit-pagination-controls">
          <label>Entries per page
            <select value={pageSize} onChange={event => { setPageSize(Number(event.target.value)); setPage(1); }}>
              {pageSizes.map(size => <option key={size} value={size}>{size}</option>)}
            </select>
          </label>
          <nav aria-label="Audit log pages">
            <button type="button" aria-label="Previous page" disabled={loading || !!error || page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={15} aria-hidden="true"/></button>
            {pageNumbers(current, last).map((n, i) => n === null ? <span key={'gap' + i} aria-hidden="true">&hellip;</span> :
              <button type="button" key={n} disabled={loading || !!error} aria-label={`Page ${n}`} aria-current={current === n ? 'page' : undefined} onClick={() => setPage(n)}>{n}</button>)}
            <button type="button" aria-label="Next page" disabled={loading || !!error || page >= last} onClick={() => setPage(page + 1)}><ChevronRight size={15} aria-hidden="true"/></button>
          </nav>
        </div>
      </footer>
    </section>
  </div>;
}
