import { ArrowRight, CalendarDays, FilePlus2, Files, FileText, FolderOpen } from 'lucide-react';
import type { AppData } from '@/lib/auth';
import { memoUrl } from '@/pages/marketing-memo-registry';
import '../../css/marketing-dashboard.css';

const memoDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export default function MarketingDashboard({ data }: { data: AppData }) {
  const dashboard = data.marketingDashboard!;
  const registry = memoUrl(data, { registry: '1' });

  return <div className="marketing-dashboard">
    <header className="marketing-dashboard-heading">
      <h1>Marketing Dashboard</h1>
      <a className="marketing-dashboard-create" href={data.urls.marketingCreate}><FilePlus2 size={17} aria-hidden="true" /> Create memo</a>
    </header>

    <div className="marketing-dashboard-panels">
      <section className="marketing-dashboard-recent" aria-labelledby="marketing-recent-heading">
        <header className="marketing-dashboard-panel-heading">
          <h2 id="marketing-recent-heading">Recent memos</h2>
          <a href={registry}>Memo Registry <ArrowRight size={16} aria-hidden="true" /></a>
        </header>
        {dashboard.recentMemos.length ? <ul>
          {dashboard.recentMemos.map(memo => <li key={memo.id}>
            <a className="marketing-dashboard-memo" href={memoUrl(data, { memo: String(memo.id) })}>
              <span className="marketing-dashboard-memo-icon"><FileText size={18} aria-hidden="true" /></span>
              <span className="marketing-dashboard-memo-title">{memo.title}</span>
              <time dateTime={memo.updated_at}>Updated {memoDate.format(new Date(memo.updated_at))}</time>
              <ArrowRight size={16} aria-hidden="true" />
            </a>
          </li>)}
        </ul> : <div className="marketing-dashboard-empty">
          <FolderOpen size={24} aria-hidden="true" />
          <p>No saved memos yet</p>
        </div>}
      </section>

      <section className="marketing-dashboard-overview" aria-labelledby="marketing-overview-heading">
        <header className="marketing-dashboard-panel-heading">
          <h2 id="marketing-overview-heading">Memo overview</h2>
        </header>
        <dl className="marketing-dashboard-stats">
          <div><dt><Files size={18} aria-hidden="true" /> Saved memos</dt><dd>{dashboard.savedCount.toLocaleString()}</dd></div>
          <div><dt><CalendarDays size={18} aria-hidden="true" /> Updated this month</dt><dd>{dashboard.updatedThisMonth.toLocaleString()}</dd></div>
        </dl>
      </section>
    </div>
  </div>;
}
