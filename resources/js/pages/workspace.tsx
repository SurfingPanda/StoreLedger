import { useEffect, useRef, useState } from 'react';
import { Activity, ArrowRight, Barcode, Building2, CalendarDays, ChevronRight, Droplets, FilePlus2, FolderOpen, LayoutDashboard, Menu, Monitor, PanelLeftClose, PanelLeftOpen, Search, Settings, UsersRound, Wifi, ShieldCheck, X, Zap } from 'lucide-react';
import SettingsPage from '@/pages/settings';
import SecurityAudit from '@/pages/security-audit';
import AutomationHealth from '@/pages/automation-health';
import Directory from '@/pages/directory';
import Users from '@/pages/users';
import PosRenewals from '@/pages/pos-renewals';
import PosVoucher from '@/pages/pos-voucher';
import Dashboard from '@/pages/dashboard';
import WorkspaceMenus from '@/components/workspace-menus';
import MarketingMemoContent from '@/components/marketing-memo-content';
import MarketingBarcodes from '@/pages/marketing-barcodes';
import MarketingCalendar from '@/pages/marketing-calendar';
import MarketingDashboard from '@/pages/marketing-dashboard';
import MarketingMemoEditor from '@/pages/marketing-memo-editor';
import { memoUrl } from '@/pages/marketing-memo-registry';
import { confirmAction, showError, showSuccess } from '@/lib/alerts';
import { Brand } from '@/components/brand';
import { post, type AppData } from '@/lib/auth';

type Module = 'All modules' | 'Rental' | 'Electricity' | 'Water' | 'UTAK POS';
const modules = [
  { name: 'Rental' as Module, icon: Building2 }, { name: 'Electricity' as Module, icon: Zap },
  { name: 'Water' as Module, icon: Droplets }, { name: 'UTAK POS' as Module, icon: Monitor },
];
export default function Workspace({ data: initialData }: { data: AppData }) {
  const [currentUser, setCurrentUser] = useState(initialData.user);
  const [calendarSearch, setCalendarSearch] = useState(() => initialData.page === 'marketing-calendar'
    ? new URLSearchParams(window.location.search).get('q')?.slice(0, 120) ?? '' : '');
  const data = { ...initialData, user: currentUser };
  const sidebarElement = useRef<HTMLElement>(null);
  const loginNoticeShown = useRef(false);
  useEffect(() => {
    if (!data.loggedIn || loginNoticeShown.current) return;
    loginNoticeShown.current = true;
    void showSuccess('Signed in successfully', 'Welcome back to your workspace.');
  }, [data.loggedIn]);
  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;
    root.classList.add('workspace-document');
    body.classList.add('workspace-document');
    window.scrollTo(0, 0);
    const sidebarPanel = sidebarElement.current;
    const stopSidebarScroll = (event: Event) => event.preventDefault();
    sidebarPanel?.addEventListener('wheel', stopSidebarScroll, { passive: false });
    sidebarPanel?.addEventListener('touchmove', stopSidebarScroll, { passive: false });
    return () => {
      root.classList.remove('workspace-document');
      body.classList.remove('workspace-document');
      sidebarPanel?.removeEventListener('wheel', stopSidebarScroll);
      sidebarPanel?.removeEventListener('touchmove', stopSidebarScroll);
    };
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active: Module = (data.page === 'utak-pos' || data.page === 'pos-voucher') ? 'UTAK POS' : (data.page === 'rental' || data.page === 'rental-voucher') ? 'Rental' : (data.page === 'electricity' || data.page === 'electricity-voucher') ? 'Electricity' : (data.page === 'water' || data.page === 'water-voucher') ? 'Water' : 'All modules';
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem('bw-sidebar-collapsed') === 'true'; } catch { return false; } });
  function toggleSidebar() { setCollapsed(value => { try { localStorage.setItem('bw-sidebar-collapsed', String(!value)); } catch {} return !value; }); }
  const [sidebar, setSidebar] = useState(false);
  const name = data.user?.name.split(' ')[0] || 'User';
  const marketing = data.user?.role === 'marketing';
  const marketingTitle = data.memoRegistry ? 'Memos' : ({
    'marketing-document-create': 'Create memo',
    'marketing-calendar': 'Activity Calendar',
    'marketing-memos': 'Memos',
    'marketing-barcodes': 'Barcode Generator',
    settings: 'My account',
  } as Record<string, string>)[data.page] ?? 'Dashboard';
  const roleLabel = ({ admin: 'Admin', accounting: 'Accounting', finance: 'Finance', it: 'IT', rso: 'RSO', marketing: 'Marketing' } as Record<string, string>)[data.user?.role ?? ''] ?? 'Team';
  function navigate(module: Module) { const urls: Record<Module, string> = { 'All modules': data.urls.dashboard, Rental: data.urls.rental, Electricity: data.urls.electricity, Water: data.urls.water, 'UTAK POS': data.urls.pos }; window.location.assign(urls[module]); }
  async function logout() {
    if (busy) return;
    setBusy(true);
    const confirmed = await confirmAction('You will be signed out of your workspace.', 'Yes, sign out');
    if (!confirmed) { setBusy(false); return; }
    setError('');
    try { const result = await post(data.urls.logout, {}); window.location.assign(result.redirect ?? data.urls.login); }
    catch {
      setError('Could not sign you out. Please try again.');
      await showError('Could not sign you out. Please try again.', 'Sign out failed');
      setBusy(false);
    }
  }
  return <div className={`admin-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
    {sidebar && <button className="sidebar-shade" aria-label="Close navigation" onClick={() => setSidebar(false)} />}
    <aside ref={sidebarElement} className={`admin-sidebar ${sidebar ? 'sidebar-open' : ''}`} aria-label="Main navigation">
      <div className="sidebar-brand"><Brand logo={data.assets.logo} title={marketing ? 'Marketing' : undefined} subtitle={marketing ? 'Memo Studio' : undefined} /><button className="mobile-close" onClick={() => setSidebar(false)} aria-label="Close navigation"><X size={19} /></button></div>
      <div className="workspace-label"><span className="workspace-initial">BW</span><div>{marketing ? 'Marketing workspace' : 'Operations workspace'}<small>{roleLabel}</small></div><ShieldCheck size={15} /></div>
      <nav className="sidebar-nav">
        {marketing ? <><p className="nav-caption">WORKSPACE</p>
        <a href={data.urls.marketingDashboard} title="Dashboard" aria-label="Dashboard" className={`nav-item ${data.page === 'marketing-workspace' ? 'nav-active' : ''}`} aria-current={data.page === 'marketing-workspace' ? 'page' : undefined}><LayoutDashboard size={18} /><span className="nav-label">Dashboard</span></a>
        <a href={data.urls.marketingCalendar} title="Activity Calendar" aria-label="Activity Calendar" className={`nav-item ${data.page === 'marketing-calendar' ? 'nav-active' : ''}`} aria-current={data.page === 'marketing-calendar' ? 'page' : undefined}><CalendarDays size={18} /><span className="nav-label">Activity Calendar</span></a>
        <a href={data.urls.marketingCreate} title="Create Memo" aria-label="Create Memo" className={`nav-item ${(data.page === 'marketing-document-create' && !data.memoRegistry) ? 'nav-active' : ''}`} aria-current={data.page === 'marketing-document-create' && !data.memoRegistry ? 'page' : undefined}><FilePlus2 size={18} aria-hidden="true" /><span className="nav-label">Create Memo</span></a>
        <a href={memoUrl(data, { registry: '1' })} title="Memos" aria-label="Memos" className={`nav-item ${data.memoRegistry ? 'nav-active' : ''}`} aria-current={data.memoRegistry ? 'page' : undefined}><FolderOpen size={18} aria-hidden="true" /><span className="nav-label">Memos</span></a>
        <a href={data.urls.marketingBarcodes} title="Barcode Generator" aria-label="Barcode Generator" className={`nav-item ${data.page === 'marketing-barcodes' ? 'nav-active' : ''}`} aria-current={data.page === 'marketing-barcodes' ? 'page' : undefined}><Barcode size={18} aria-hidden="true" /><span className="nav-label">Barcode Generator</span></a></> : <>
        <p className="nav-caption">WORKSPACE</p>
        <button className={`nav-item ${active === 'All modules' && data.page === 'dashboard' ? 'nav-active' : ''}`} aria-current={active === 'All modules' && data.page === 'dashboard' ? 'page' : undefined} title="Dashboard" aria-label="Dashboard" onClick={() => navigate('All modules')}><LayoutDashboard size={18} /><span className="nav-label">Dashboard</span></button>
        <a href={data.urls.directory} title="Stores & suppliers" aria-label="Stores & suppliers" className={`nav-item ${data.page === 'directory' ? 'nav-active' : ''}`} aria-current={data.page === 'directory' ? 'page' : undefined}><Building2 size={18} /><span className="nav-label">Stores & suppliers</span></a>
        <p className="nav-caption modules-caption">MONITORING</p>
        {modules.map(({ name, icon: Icon }) => <button key={name} className={`nav-item ${active === name ? 'nav-active' : ''}`} aria-current={active === name ? 'page' : undefined} title={name} aria-label={name} onClick={() => navigate(name)}><Icon size={18} /><span className="nav-label">{name}</span><ChevronRight size={13} className="nav-chevron" /></button>)}
        <a href={data.urls.internetSoa} title="Internet SOA Monitoring" aria-label="Internet SOA Monitoring" className={`nav-item ${(data.page === 'internet-soa' || data.page === 'internet-voucher') ? 'nav-active' : ''}`} aria-current={(data.page === 'internet-soa' || data.page === 'internet-voucher') ? 'page' : undefined}><Wifi size={18} /><span className="nav-label">Internet SOA Monitoring</span><ChevronRight size={13} className="nav-chevron" /></a>
        <><p className="nav-caption modules-caption">{data.user?.role === 'admin' ? 'ADMINISTRATION' : 'WORKSPACE SETTINGS'}</p>{data.user?.role === 'admin' && <a href={data.urls.users} title="Users & access" aria-label="Users & access" className={`nav-item ${data.page === 'users' ? 'nav-active' : ''}`} aria-current={data.page === 'users' ? 'page' : undefined}><UsersRound size={18} /><span className="nav-label">Users & access</span></a>}{data.user?.role === 'admin' && <a href={data.urls.securityAudit} title="Audit log" aria-label="Audit log" className={`nav-item ${data.page === 'security-audit' ? 'nav-active' : ''}`} aria-current={data.page === 'security-audit' ? 'page' : undefined}><ShieldCheck size={18} /><span className="nav-label">Audit log</span></a>}{data.user?.role === 'admin' && <a href={data.urls.automationHealth} title="Automation health" aria-label="Automation health" className={`nav-item ${data.page === 'automation-health' ? 'nav-active' : ''}`} aria-current={data.page === 'automation-health' ? 'page' : undefined}><Activity size={18} /><span className="nav-label">Automation health</span></a>}<a href={data.urls.settings} title="Settings" aria-label="Settings" className={`nav-item ${data.page === 'settings' ? 'nav-active' : ''}`} aria-current={data.page === 'settings' ? 'page' : undefined}><Settings size={18} /><span className="nav-label">Settings</span></a></>
        </>}
      </nav>
      {!marketing && <div className="sidebar-process"><span className="nav-caption">ONE CONNECTED PROCESS</span><div><span>IT</span><ArrowRight size={12} /><span>Accounting</span></div><div><span>Finance</span><ArrowRight size={12} /><span>RSO</span></div><p>From voucher to payment,<br />everyone stays in the loop.</p></div>}
      <div className={marketing ? "sidebar-account mt-auto" : "sidebar-account"}><span className="account-avatar">{name.slice(0, 1).toUpperCase()}</span><div><strong>{data.user?.name}</strong><small>{roleLabel} workspace</small></div></div>
    </aside>

    <div className="admin-body">
      <header className="admin-topbar"><div className="breadcrumb"><button className="desktop-sidebar-toggle" onClick={toggleSidebar} aria-label={collapsed ? 'Expand sidebar' : 'Minimize sidebar'} aria-expanded={!collapsed} title={collapsed ? 'Expand sidebar' : 'Minimize sidebar'}>{collapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}</button><button className="mobile-menu" aria-label="Open navigation" onClick={() => setSidebar(true)}><Menu size={21} /></button><span>Workspace</span><ChevronRight size={13} /><strong>{marketing ? marketingTitle : data.page === 'security-audit' ? 'Audit log' : data.page === 'automation-health' ? 'Automation health' : data.page === 'directory' ? 'Stores & suppliers' : data.page === 'users' ? 'Users & access' : data.page === 'settings' ? 'Settings' : (data.page === 'internet-soa' || data.page === 'internet-voucher') ? 'Internet SOA Monitoring' : active === 'All modules' ? 'Dashboard' : active}</strong></div>
        {marketing && data.page === 'marketing-calendar' && <label className="marketing-calendar-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" aria-label="Search calendar activities" placeholder="Search activities…" maxLength={120}
            value={calendarSearch} onChange={event => setCalendarSearch(event.target.value)} />
        </label>}
        <div className="topbar-actions"><span className="admin-access"><ShieldCheck size={14} />{roleLabel} access</span><span className="topbar-separator" /><WorkspaceMenus data={data} roleLabel={roleLabel} busy={busy} logout={logout} /></div></header>
      <div className="workspace-scroll-region" id="workspace-scroll-region" tabIndex={-1} aria-label="Workspace content">
      <main className="admin-content">
        {data.page === 'settings' ? <SettingsPage data={data} onProfileChange={setCurrentUser} />
          : marketing ? (data.page === 'marketing-workspace' ? <MarketingDashboard data={data} /> : data.page === 'marketing-calendar' ? <MarketingCalendar data={data} search={calendarSearch} /> : data.page === 'marketing-document-create' ? <MarketingMemoEditor data={data} />
          : data.page === 'marketing-memos' ? <MarketingMemoContent />
          : data.page === 'marketing-barcodes' && data.barcodePrefixes && data.barcodeCategories
            ? <MarketingBarcodes data={{ urls: data.urls, barcodePrefixes: data.barcodePrefixes, barcodeCategories: data.barcodeCategories }} />
            : null) : (data.page === 'security-audit' ? <SecurityAudit data={data} /> : data.page === 'automation-health' ? <AutomationHealth data={data} /> : data.page === 'directory' ? <Directory data={data} /> : data.page === 'users' ? <Users data={data} /> : ['pos-voucher', 'internet-voucher', 'water-voucher', 'electricity-voucher', 'rental-voucher'].includes(data.page) ? <PosVoucher key={data.page} data={data} /> : ['utak-pos', 'internet-soa', 'water', 'electricity', 'rental'].includes(data.page) ? <PosRenewals key={data.page} data={data} /> : <Dashboard data={data} />)}
        {error && <div className="form-alert" role="alert">{error}</div>}
        {!marketing && <footer className="dashboard-footer"><span>BW Superbakeshop · Rental & renewal management</span><span>One workspace. Every detail accounted for.</span></footer>}
      </main>
      </div>
    </div>
  </div>;
}
