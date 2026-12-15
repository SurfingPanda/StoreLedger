import { ArrowRight, CalendarDays, FilePlus2, Files, FileText, FolderOpen } from 'lucide-react';
import type { AppData, MarketingActivityWeek } from '@/lib/auth';
import { memoUrl } from '@/pages/marketing-memo-registry';
import '../../css/marketing-dashboard.css';

const memoDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const activityDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const activityColors: Record<string, string> = {
  Campaign: '#2455b8', Promotion: '#c74b14', Content: '#087e77', Event: '#8656b5',
  Meeting: '#c38c10', Deadline: '#b72f55', Other: '#69768d',
};

function ActivityChart({ weeks, calendar }: { weeks: MarketingActivityWeek[]; calendar: string }) {
  const totals = weeks.map(week => Object.values(week.counts).reduce((total, count) => total + count, 0));
  const maximum = Math.max(1, ...totals);
  const types = Object.keys(weeks[0]?.counts ?? {}).filter(type => weeks.some(week => week.counts[type] > 0));

  return <section className="marketing-dashboard-activity" aria-labelledby="marketing-activity-heading">
    <header className="marketing-dashboard-panel-heading">
      <div>
        <h2 id="marketing-activity-heading">Marketing activities by week</h2>
        <p>This week and the next five</p>
      </div>
      <a href={calendar}>Open calendar <ArrowRight size={16} aria-hidden="true" /></a>
    </header>

    <ol className="marketing-activity-weeks">
      {weeks.map((week, index) => {
        const total = totals[index];
        const day = week.calendarDay ?? week.start;
        const url = new URL(calendar);
        url.searchParams.set('month', day.slice(0, 7));
        url.searchParams.set('day', day);
        const start = activityDate.format(new Date(`${week.start}T00:00:00Z`));
        const end = activityDate.format(new Date(`${week.end}T00:00:00Z`));
        const segments = Object.entries(week.counts).filter(([, count]) => count > 0);
        const label = [`${start}–${end}, ${total} ${total === 1 ? 'activity' : 'activities'}`, ...segments.map(([type, count]) => `${type} ${count}`)].join('. ');

        return <li key={week.start}>
          <a className="marketing-activity-week" href={url.toString()} title={label} aria-label={`${label}. Open calendar.`}>
            <span className="marketing-activity-track" aria-hidden="true">
              <span className="marketing-activity-stack" style={{ height: `${total / maximum * 100}%` }}>
                <span className="marketing-activity-count">{total}</span>
                {segments.map(([type, count]) => <span key={type} className="marketing-activity-segment"
                  style={{ flexGrow: count, backgroundColor: activityColors[type] ?? activityColors.Other }} />)}
              </span>
            </span>
            <time dateTime={week.start}>{start}</time>
          </a>
        </li>;
      })}
    </ol>

    {types.length ? <ul className="marketing-activity-legend" aria-label="Activity types">
      {types.map(type => <li key={type}><span aria-hidden="true" style={{ backgroundColor: activityColors[type] ?? activityColors.Other }} />{type}</li>)}
    </ul> : <p className="marketing-activity-empty">No activities scheduled for these weeks.</p>}
  </section>;
}

export default function MarketingDashboard({ data }: { data: AppData }) {
  const dashboard = data.marketingDashboard!;
  const registry = memoUrl(data, { registry: '1' });

  return <div className="marketing-dashboard">
    <header className="marketing-dashboard-heading">
      <h1>Marketing Dashboard</h1>
      <a className="marketing-dashboard-create" href={data.urls.marketingCreate}><FilePlus2 size={17} aria-hidden="true" /> Create memo</a>
    </header>

    <ActivityChart weeks={dashboard.activityWeeks} calendar={data.urls.marketingCalendar} />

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
