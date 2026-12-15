import ResponsiveTable from '@/components/responsive-table';
import { useTablePreference } from '@/lib/table-preferences';
import { useTableSort } from '@/components/table-sort';
import { TablePagination } from '@/components/table-presentation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Ban, CalendarDays, CheckCircle2, ChevronRight, Clock, Code2, Eye, EyeOff, KeyRound, Layers3, LoaderCircle, LockKeyhole, Mail, Pencil, Plus, RefreshCw, Search, ShieldCheck, UserCheck, UserRound, UserRoundPlus, UsersRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { post, RequestError, type AppData } from '@/lib/auth';
import { showSuccess } from '@/lib/alerts';
import '../../css/users-access.css';

type Account = { id: number; name: string; email: string; role: string; is_active: boolean; created_at: string; last_login_at: string | null };
type Results = { users: { data: Account[]; total: number; last_page: number; from: number | null; to: number | null }; summary: { total: number; active: number; disabled: number; admins: number }; current_user_id: number };
type Editor = { kind: 'create' } | { kind: 'edit' | 'password' | 'status'; account: Account };
const roles: Record<string, { label: string; detail: string }> = {
  admin: { label: 'Admin', detail: 'Manage accounts, records, recurring schedules, and workspace settings.' },
  accounting: { label: 'Accounting', detail: 'Process vouchers, add comments, and review request history.' },
  finance: { label: 'Finance', detail: 'Record payments, attach payment proof, and add comments.' },
  it: { label: 'IT', detail: 'Review the dashboard, monitoring records, and request history.' },
  rso: { label: 'RSO', detail: 'Review requests and receive configured workflow email updates.' },
  marketing: { label: 'Marketing', detail: 'Create, format, and save branded memos in the document editor.' },
};
const date = (value: string | null) => value ? new Date(value).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }) : 'Not recorded';

export default function Users({ data }: { data: AppData }) {
  const [result, setResult] = useState<Results | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useTablePreference('search', '');
  const [query, setQuery] = useState(search);
  const [roleFilter, setRoleFilter] = useTablePreference('roleFilter', 'all');
  const [statusFilter, setStatusFilter] = useTablePreference('statusFilter', 'all');
  const [page, setPage] = useState(1);
  const sorting = useTableSort('name', 'asc', () => setPage(1));
  const [perPage, setPerPage] = useTablePreference('perPage', 15);
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('it');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const guard = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setLoadError('');
    const url = new URL(data.urls.userRecords);
    for (const [key, value] of Object.entries({ search, role: roleFilter, status: statusFilter, sort: sorting.sort, direction: sorting.direction, per_page: String(perPage), page: String(page) })) url.searchParams.set(key, value);
    fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' }, signal: controller.signal })
      .then(async response => { if (!response.ok) throw new Error('Could not load accounts. Check your session and try again.'); return response.json() as Promise<Results>; })
      .then(setResult).catch(error => { if (!controller.signal.aborted) setLoadError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [data.urls.userRecords, search, roleFilter, statusFilter, page, revision, perPage, sorting.sort, sorting.direction]);

  function open(value: Editor) {
    setError(''); setErrors({}); setPassword(''); setConfirmation(''); setVisible(false);
    if (value.kind === 'edit') { setName(value.account.name); setEmail(value.account.email); setRole(value.account.role); }
    else { setName(''); setEmail(''); setRole('it'); }
    setEditor(value);
  }
  function close() { if (!guard.current) { setEditor(null); setPassword(''); setConfirmation(''); } }
  const starterPassword = data.marketingStarterPassword;
  const usesMarketingStarter = editor?.kind === 'create' && role === 'marketing' && password === starterPassword;

  function changeRole(nextRole: string) {
    setRole(nextRole);
    if (editor?.kind !== 'create' || !starterPassword) return;

    if (nextRole === 'marketing' && !password && !confirmation) {
      setPassword(starterPassword);
      setConfirmation(starterPassword);
    } else if (role === 'marketing' && nextRole !== 'marketing') {
      if (password === starterPassword) setPassword('');
      if (confirmation === starterPassword) setConfirmation('');
    }
  }

  const ownAccount = editor && editor.kind !== 'create' && editor.account.id === result?.current_user_id;
  const field = (key: string) => ({ 'aria-invalid': !!errors[key] || undefined, 'aria-describedby': errors[key] ? `user-${key}-error` : undefined });
  const fieldError = (key: string) => errors[key] && <p className="field-error" id={`user-${key}-error`} role="alert">{errors[key][0]}</p>;
  async function save(event: FormEvent) {
    event.preventDefault(); if (!editor || guard.current) return;
    guard.current = true; setSaving(true); setError(''); setErrors({});
    const account = editor.kind === 'create' ? null : editor.account;
    let url = data.urls.userRecords;
    let payload: Record<string, unknown>;
    if (editor.kind === 'status') { url += `/${account!.id}/status`; payload = { is_active: !account!.is_active }; }
    else if (editor.kind === 'password') { url += `/${account!.id}/password`; payload = { password, password_confirmation: confirmation }; }
    else {
      if (account) url += `/${account.id}`;
      payload = { name: name.trim(), email: email.trim(), role, ...(editor.kind === 'create' ? { password, password_confirmation: confirmation } : {}) };
    }
    try {
      const response = await post<{ message: string; redirect?: string | null; reload?: boolean }>(url, payload);
      setPassword(''); setConfirmation('');
      if (response.redirect) { window.location.assign(response.redirect); return; }
      if (response.reload) { window.location.reload(); return; }
      setEditor(null);
      void showSuccess('Success', response.message);
      if (editor.kind === 'create') { setPage(1); setRoleFilter('all'); setStatusFilter('all'); setSearch(''); setQuery(''); }
      else if (result?.users.data.length === 1 && page > 1) setPage(value => value - 1);
      setRevision(value => value + 1);
    } catch (error) {
      if (error instanceof RequestError) { setErrors(error.errors); setError(Object.keys(error.errors).length ? Object.values(error.errors).flat().join(' ') : error.message); }
      else setError('Could not save the account. Please try again.');
      requestAnimationFrame(() => form.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus());
    } finally { guard.current = false; setSaving(false); }
  }
  function metricFilter(value: string) {
    setStatusFilter(value === 'admins' ? 'active' : value);
    setRoleFilter(value === 'admins' ? 'admin' : 'all');
    setSearch('');
    setQuery('');
    setPage(1);
  }

  const metrics = [
    { label: 'Total accounts', value: result?.summary.total, filter: 'all', icon: UsersRound },
    { label: 'Active accounts', value: result?.summary.active, filter: 'active', icon: UserRoundPlus },
    { label: 'Disabled accounts', value: result?.summary.disabled, filter: 'disabled', icon: Ban },
    { label: 'Active admins', value: result?.summary.admins, filter: 'admins', icon: ShieldCheck },
  ];

  return <section className="users-page">
    <header className="users-hero">
      <div className="users-hero-copy">
        <p className="dashboard-kicker">Administration</p>
        <h1>Users &amp; access</h1>
        <p>Manage who can sign in and what each team member can do.</p>
      </div>
      <img className="users-hero-art" src={data.assets.usersAccessIllustration} alt="" />
      <Button className="users-primary-action" onClick={() => open({ kind: 'create' })}><Plus size={18} aria-hidden="true" />Add user</Button>
    </header>

    <div className="user-summary-grid" role="group" aria-label="Account summary">
      {metrics.map(({ label, value, filter, icon: Icon }) => <button
        key={filter}
        type="button"
        className="user-summary-card"
        data-filter={filter}
        aria-pressed={!search && (filter === 'admins' ? roleFilter === 'admin' && statusFilter === 'active' : roleFilter === 'all' && statusFilter === filter)}
        onClick={() => metricFilter(filter)}
      >
        <span className="user-summary-icon"><Icon aria-hidden="true" /></span>
        <span className="user-summary-text">{label}<strong>{loadError ? '—' : value ?? '—'}</strong></span>
        <ChevronRight className="user-summary-arrow" aria-hidden="true" />
      </button>)}
    </div>

    <section className="register-panel user-register" aria-labelledby="users-register-title">
      <div className="section-heading users-register-heading">
        <div className="users-register-title">
          <Layers3 className="users-register-icon" aria-hidden="true" />
          <div>
            <h2 id="users-register-title">Workspace accounts</h2>
            <p>Disabled accounts stay in the system to preserve request and payment history.</p>
          </div>
        </div>
        <Button variant="outline" size="icon" disabled={loading} onClick={() => setRevision(value => value + 1)} aria-label="Refresh users">
          <RefreshCw size={18} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
        </Button>
      </div>

      <div className="user-register-controls">
        <form className="user-search" onSubmit={event => { event.preventDefault(); setSearch(query.trim()); setPage(1); }}>
          <label>
            <Search size={17} aria-hidden="true" />
            <input aria-label="Search users by name or email" placeholder="Search name or email..." value={query} maxLength={150} onChange={event => setQuery(event.target.value)} />
          </label>
          <Button size="sm" className="users-primary-action" type="submit"><Search size={16} aria-hidden="true" />Search</Button>
          <Button size="sm" variant="outline" type="button" onClick={() => metricFilter('all')}><RefreshCw size={16} aria-hidden="true" />Reset filters</Button>
        </form>
        <div className="users-filters">
          <label>Role<select value={roleFilter} onChange={event => { setRoleFilter(event.target.value); setPage(1); }}>
            <option value="all">All roles</option>
            {Object.entries(roles).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
          </select></label>
          <label>Status<select value={statusFilter} onChange={event => { setStatusFilter(event.target.value); setPage(1); }}>
            <option value="all">All accounts</option>
            <option value="active">Active</option>
            <option value="disabled">Disabled</option>
          </select></label>
        </div>
      </div>

      {loadError ? <div className="pos-load-error" role="alert">
        <p>{loadError}</p>
        <Button variant="outline" onClick={() => setRevision(value => value + 1)}>Try again</Button>
      </div> : <div className="voucher-table-scroll users-table-frame" tabIndex={0} role="region" aria-label="Scrollable workspace accounts" aria-busy={loading}>
        <ResponsiveTable className="ledger-table voucher-table user-table" aria-label="Workspace accounts">
          <thead><tr>
            {sorting.header('name', 'Team member')}
            {sorting.header('role', 'Role')}
            {sorting.header('is_active', 'Status')}
            {sorting.header('last_login_at', <><Clock size={15} aria-hidden="true" />Last sign-in</>)}
            {sorting.header('created_at', <><CalendarDays size={15} aria-hidden="true" />Date created</>)}
            <th scope="col">Actions</th>
          </tr></thead>
          <tbody>
            {!loading && result?.users.data.map(account => {
              const isSelf = account.id === result.current_user_id;
              const RoleIcon = account.role === 'admin' ? ShieldCheck : account.role === 'it' ? Code2 : UserRound;
              return <tr key={account.id} className={!account.is_active ? 'user-disabled-row' : ''}>
                <td><div className="user-identity">
                  <span className="user-avatar" aria-hidden="true">{account.name.slice(0, 2).toUpperCase()}</span>
                  <div>
                    <strong>{account.name}{isSelf && <span className="user-self-tag">You</span>}</strong>
                    <small><Mail size={14} aria-hidden="true" />{account.email}</small>
                  </div>
                </div></td>
                <td><span className="user-role" data-role={account.role}><RoleIcon size={15} aria-hidden="true" />{roles[account.role]?.label ?? account.role}</span></td>
                <td><span className="user-state" data-active={account.is_active}><i aria-hidden="true" />{account.is_active ? 'Active' : 'Disabled'}</span></td>
                <td><span className="user-date"><Clock size={14} aria-hidden="true" />{date(account.last_login_at)}</span></td>
                <td><span className="user-date"><CalendarDays size={14} aria-hidden="true" />{date(account.created_at)}</span></td>
                <td><div className="user-actions">
                  <button type="button" onClick={() => open({ kind: 'edit', account })} aria-label={`Edit ${account.name}`}><Pencil size={15} aria-hidden="true" /><span>Edit</span></button>
                  <button type="button" onClick={() => open({ kind: 'password', account })} aria-label={`Reset password for ${account.name}`}><LockKeyhole size={15} aria-hidden="true" /><span>Password</span></button>
                  <button
                    type="button"
                    disabled={isSelf}
                    onClick={() => open({ kind: 'status', account })}
                    className={account.is_active ? 'user-disable-action' : 'user-enable-action'}
                    title={isSelf ? 'You cannot disable your own account' : undefined}
                    aria-label={`${account.is_active ? 'Disable' : 'Enable'} ${account.name}`}
                  >
                    {account.is_active ? <Ban size={15} aria-hidden="true" /> : <UserCheck size={15} aria-hidden="true" />}
                    <span>{account.is_active ? 'Disable' : 'Enable'}</span>
                  </button>
                </div></td>
              </tr>;
            })}
          </tbody>
        </ResponsiveTable>
        {loading ? <div className="register-empty" role="status"><LoaderCircle size={24} className="animate-spin" /><p>Loading accounts...</p></div> : !result?.users.data.length && <div className="register-empty"><UsersRound size={28} /><h3>No matching accounts</h3><p>Try another name, email, role, or status.</p><button type="button" onClick={() => metricFilter('all')}>Clear filters</button></div>}
      </div>}

      <TablePagination page={page} lastPage={result?.users.last_page ?? 1} total={result?.users.total ?? 0} from={result?.users.from ?? 0} to={result?.users.to ?? 0} disabled={loading || !!loadError} onPage={setPage} perPage={perPage} onPerPage={setPerPage} status={loading ? 'Loading records...' : loadError ? 'Records unavailable' : undefined} />
    </section>
    <Dialog open={!!editor} onOpenChange={value => { if (!value) close(); }}><DialogContent showClose={false} className={`user-editor user-editor-${editor?.kind ?? 'create'}`}>
      <div className="user-editor-header"><div className="user-editor-heading"><span className="user-editor-symbol">{editor?.kind === 'password' ? <KeyRound size={23} /> : <UserRound size={23} />}</span><div><p className="user-editor-eyebrow">WORKSPACE ACCESS</p><DialogTitle className="user-editor-title">{editor?.kind === 'create' ? 'Add a team member' : editor?.kind === 'edit' ? 'Edit account' : editor?.kind === 'password' ? 'Reset password' : editor?.kind === 'status' && editor.account.is_active ? 'Disable account?' : 'Enable account?'}</DialogTitle></div></div><DialogDescription className="user-editor-description">{editor?.kind === 'create' ? 'Set up their profile, choose a role, and create their login.' : editor?.kind === 'edit' ? 'Keep profile details and team permissions up to date.' : editor?.kind === 'password' ? `Create a new password for ${editor.account.name}. Existing sessions will be signed out.` : editor?.kind === 'status' ? editor.account.is_active ? 'Access will be revoked immediately. Their request and payment history will be kept.' : 'This user can sign in again with their existing password.' : ''}</DialogDescription></div>
      <form ref={form} onSubmit={save} aria-busy={saving} className="user-editor-form"><div className="user-editor-body">{error && <div className="form-alert" role="alert">{error}</div>}<fieldset className="soa-form-fields" disabled={saving}>
        {(editor?.kind === 'create' || editor?.kind === 'edit') && <>
          <section className="user-form-section" aria-labelledby="user-profile-heading"><div className="user-form-section-heading"><span className="user-section-number">1</span><h3 id="user-profile-heading">Profile details</h3>{editor.kind === 'create' && <span className="user-new-active"><i />Active on creation</span>}</div><div className="user-form-grid"><div className="field-group"><label htmlFor="user-name">Full name <span aria-hidden="true">*</span></label><Input id="user-name" value={name} onChange={event => setName(event.target.value)} required maxLength={100} autoComplete="name" placeholder="e.g. Juan Dela Cruz" {...field('name')} />{fieldError('name')}</div><div className="field-group"><label htmlFor="user-email">Email address <span aria-hidden="true">*</span></label><Input id="user-email" type="email" value={email} onChange={event => setEmail(event.target.value)} required maxLength={254} autoComplete="off" placeholder="name@bwbakeshop.com" {...field('email')} />{fieldError('email')}</div></div></section>
          <section className="user-form-section" aria-labelledby="user-role-heading"><div className="user-form-section-heading"><span className="user-section-number">2</span><h3 id="user-role-heading">Role & permissions</h3></div><div className="field-group"><label htmlFor="user-role">Team role</label><select id="user-role" value={role} onChange={event => changeRole(event.target.value)} disabled={!!ownAccount} {...field('role')}>{Object.entries(roles).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}</select>{fieldError('role')}<div className="user-role-explainer"><ShieldCheck size={17} /><div><strong>{roles[role]?.label} access</strong><p>{roles[role]?.detail}{ownAccount && ' Your own admin role cannot be changed here.'}</p></div></div></div></section>
        </>}
        {(editor?.kind === 'create' || editor?.kind === 'password') && <section className="user-form-section" aria-labelledby="user-security-heading"><div className="user-form-section-heading"><span className="user-section-number">{editor.kind === 'create' ? '3' : <KeyRound size={13} />}</span><h3 id="user-security-heading">Login security</h3><button type="button" className="user-password-toggle" aria-pressed={visible} onClick={() => setVisible(value => !value)}>{visible ? <EyeOff size={14} /> : <Eye size={14} />}{visible ? 'Hide' : 'Show'} passwords</button></div><div className="user-form-grid"><div className="field-group"><label htmlFor="user-password">{editor.kind === 'create' ? 'Password' : 'New password'} <span aria-hidden="true">*</span></label><Input id="user-password" type={visible ? 'text' : 'password'} value={password} onChange={event => setPassword(event.target.value)} required minLength={usesMarketingStarter ? undefined : 8} maxLength={128} autoComplete="new-password" placeholder="At least 8 characters" {...field('password')} />{fieldError('password')}</div><div className="field-group"><label htmlFor="user-password-confirm">Confirm password <span aria-hidden="true">*</span></label><Input id="user-password-confirm" type={visible ? 'text' : 'password'} value={confirmation} onChange={event => setConfirmation(event.target.value)} required minLength={usesMarketingStarter ? undefined : 8} maxLength={128} autoComplete="new-password" placeholder="Re-enter password" /></div></div><div className="user-password-guide"><span className={usesMarketingStarter || password.length >= 8 ? 'requirement-met' : ''}><CheckCircle2 size={12} />{usesMarketingStarter ? 'Marketing starter password' : '8 characters minimum'}</span><span className={password.length > 0 && password === confirmation ? 'requirement-met' : ''}><CheckCircle2 size={12} />Passwords match</span></div></section>}
        {editor?.kind === 'status' && <div className="user-status-summary"><strong>{editor.account.name}</strong><span>{editor.account.email}</span><small>{roles[editor.account.role]?.label}</small></div>}
      </fieldset></div><div className="user-editor-footer"><span><ShieldCheck size={14} />{editor?.kind === 'create' ? 'Share login details securely.' : editor?.kind === 'password' ? 'Share the new password securely.' : 'Admin access only'}</span><div><Button type="button" variant="outline" disabled={saving} onClick={close}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? <><LoaderCircle className="animate-spin" />Saving...</> : editor?.kind === 'create' ? <><Plus size={15} />Create account</> : editor?.kind === 'password' ? 'Reset password' : editor?.kind === 'status' ? editor.account.is_active ? 'Disable account' : 'Enable account' : 'Save changes'}</Button></div></div></form>
    </DialogContent></Dialog>
  </section>;
}
