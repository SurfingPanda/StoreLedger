import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Clock3, Filter, MapPin, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { post, RequestError, type AppData, type MarketingActivity } from '@/lib/auth';
import '../../css/marketing-calendar.css';

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const views = ['month', 'week', 'day', 'list'] as const;
type CalendarView = typeof views[number];
const quickTypes = [['', 'All'], ['Campaign', 'Campaigns'], ['Promotion', 'Promotions'], ['Content', 'Content'], ['Event', 'Events']];
const milestoneTypes = new Set(['Campaign', 'Promotion', 'Event', 'Deadline']);
const monthLabel = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeZone: 'UTC' });
const timeLabel = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
const shortDayLabel = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const rangeLabel = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const dateKey = (date: Date) => date.toISOString().slice(0, 10);
const atUtc = (value: string) => new Date(`${value}T00:00:00Z`);
const addDays = (date: Date, days: number) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days));
const weekdayOffset = (date: Date) => (date.getUTCDay() + 6) % 7;
const supportedDate = (date: Date) => date.getUTCFullYear() >= 1000 && date.getUTCFullYear() <= 9999;
const formatTime = (value: string) => timeLabel.format(new Date(`2000-01-01T${value}:00Z`));

function activityTime(activity: MarketingActivity) {
  if (!activity.starts_at) return 'All day';
  const start = formatTime(activity.starts_at);
  return activity.ends_at ? `${start} – ${formatTime(activity.ends_at)}` : start;
}

type CalendarDialog = { mode: 'new' | 'day' } | { mode: 'view' | 'edit' | 'remove'; activity: MarketingActivity };

export default function MarketingCalendar({ data, search }: { data: AppData; search: string }) {
  const { month, today, activities, activityTypes } = data.marketingCalendar!;
  const params = new URLSearchParams(window.location.search);
  const view = views.find(option => option === params.get('view')) ?? 'month';
  const firstDay = atUtc(`${month}-01`);
  const year = firstDay.getUTCFullYear();
  const monthIndex = firstDay.getUTCMonth();
  const offset = weekdayOffset(firstDay);
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const [selected, setSelected] = useState(() => {
    const day = params.get('day');
    if (day && /^\d{4}-\d{2}-\d{2}$/.test(day) && day.startsWith(month) && Number(day.slice(-2)) >= 1 && Number(day.slice(-2)) <= daysInMonth) return day;
    return today.startsWith(month) ? today : `${month}-01`;
  });
  const [type, setType] = useState(() => activityTypes.find(option => option === params.get('type')) ?? '');
  const [timing, setTiming] = useState(() => params.get('timing') === 'all-day' ? 'all-day' : params.get('timing') === 'timed' ? 'timed' : '');
  const [dialog, setDialog] = useState<CalendarDialog | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const selectedDayButton = useRef<HTMLButtonElement>(null);
  const dialogHeading = useRef<HTMLHeadingElement>(null);
  const activity = dialog && 'activity' in dialog ? dialog.activity : null;
  useEffect(() => {
    if (dialog && dialog.mode !== 'new' && dialog.mode !== 'edit') dialogHeading.current?.focus();
  }, [dialog]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const byDay = new Map<string, MarketingActivity[]>();
  const query = search.trim().toLocaleLowerCase();
  const filtered = Boolean(query || type || timing);
  const orderedActivities = activities.filter(entry =>
    (!type || (entry.activity_type ?? 'Other') === type)
    && (!timing || (timing === 'timed' ? entry.starts_at !== null : entry.starts_at === null))
    && (!query || [entry.title, entry.activity_type, entry.location, entry.notes].some(value => value?.toLocaleLowerCase().includes(query)))
  ).sort((a, b) => a.activity_date.localeCompare(b.activity_date) || (a.starts_at ?? '').localeCompare(b.starts_at ?? ''));
  for (const activity of orderedActivities) {
    const group = byDay.get(activity.activity_date) ?? [];
    group.push(activity);
    byDay.set(activity.activity_date, group);
  }
  const agenda = byDay.get(selected) ?? [];
  const upcoming = orderedActivities.filter(entry => entry.activity_date > selected && milestoneTypes.has(entry.activity_type ?? '')).slice(0, 3);
  const selectedDate = atUtc(selected);
  const weekStart = addDays(selectedDate, -weekdayOffset(selectedDate));
  const gridStart = view === 'week' ? weekStart : addDays(firstDay, -offset);
  const cellCount = view === 'week' ? 7 : Math.ceil((offset + daysInMonth) / 7) * 7;
  const previewLimit = view === 'week' ? 4 : 2;
  const heading = view === 'week' ? rangeLabel.formatRange(weekStart, addDays(weekStart, 6))
    : view === 'day' ? dayLabel.format(selectedDate) : monthLabel.format(firstDay);
  const periodMonths = view === 'month' || view === 'list';
  const previous = periodMonths ? new Date(Date.UTC(year, monthIndex - 1, 1)) : addDays(selectedDate, view === 'week' ? -7 : -1);
  const next = periodMonths ? new Date(Date.UTC(year, monthIndex + 1, 1)) : addDays(selectedDate, view === 'week' ? 7 : 1);
  const periodName = periodMonths ? 'month' : view;
  const emptyMessage = filtered ? 'No activities match your filters.' : 'No activities scheduled.';

  function calendarUrl(day: string, targetView: CalendarView = view, keepFilters = true) {
    const url = new URL(data.urls.marketingCalendar, window.location.href);
    url.searchParams.set('month', day.slice(0, 7));
    url.searchParams.set('day', day);
    if (targetView !== 'month') url.searchParams.set('view', targetView);
    if (keepFilters && query) url.searchParams.set('q', search.trim());
    if (keepFilters && type) url.searchParams.set('type', type);
    if (keepFilters && timing) url.searchParams.set('timing', timing);
    return url.toString();
  }

  function openDialog(next: CalendarDialog | null, trigger?: HTMLButtonElement) {
    if (trigger) opener.current = trigger;
    setError('');
    setDialog(next);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (dialog?.mode !== 'new' && dialog?.mode !== 'edit')) return;
    const fields = new FormData(event.currentTarget);
    const endpoint = data.urls.marketingActivities;
    setBusy(true);
    setError('');
    try {
      const editing = dialog.mode === 'edit' ? dialog.activity : null;
      const saved = await post<{ activity_date: string }>(editing ? `${endpoint}/${editing.id}` : endpoint, {
        ...(editing ? { _method: 'PUT' } : {}),
        title: String(fields.get('title') ?? '').trim(),
        activity_date: fields.get('activity_date'),
        activity_type: fields.get('activity_type'),
        starts_at: fields.get('starts_at'),
        ends_at: fields.get('ends_at'),
        location: fields.get('location'),
        notes: fields.get('notes'),
      });
      window.location.assign(calendarUrl(saved.activity_date, view, false));
    } catch (failure) {
      setError(failure instanceof RequestError ? Object.values(failure.errors).flat()[0] ?? failure.message : 'Could not save the activity.');
      setBusy(false);
    }
  }

  async function remove(activity: MarketingActivity) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await post(`${data.urls.marketingActivities}/${activity.id}`, { _method: 'DELETE' });
      window.location.assign(calendarUrl(selected));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not remove the activity.');
    } finally {
      setBusy(false);
    }
  }

  function showActivity(entry: MarketingActivity, trigger: HTMLButtonElement) {
    setSelected(entry.activity_date);
    openDialog({ mode: 'view', activity: entry }, trigger);
  }

  function activityList(entries: MarketingActivity[]) {
    return entries.length ? <ul className="marketing-calendar-agenda-list">
      {entries.map(entry => <li key={entry.id}>
        <button type="button" className="marketing-calendar-entry marketing-calendar-activity-card" data-type={entry.activity_type ?? 'Other'}
          aria-haspopup="dialog" onClick={event => showActivity(entry, event.currentTarget)}>
          <span className="marketing-calendar-entry-info">
            <span className="marketing-calendar-entry-meta">
              <span>{activityTime(entry)}</span>
              {entry.activity_type && <span className="marketing-calendar-type-tag">{entry.activity_type}</span>}
            </span>
            <strong>{entry.title}</strong>
            {entry.notes && <small className="marketing-calendar-entry-notes">{entry.notes}</small>}
            {entry.location && <small><MapPin size={13} aria-hidden="true" /> {entry.location}</small>}
          </span>
          <ChevronRight size={15} aria-hidden="true" />
        </button>
      </li>)}
    </ul> : <div className="marketing-calendar-empty"><CalendarDays size={21} aria-hidden="true" /><p>{emptyMessage}</p></div>;
  }

  return <div className="marketing-calendar">
    <header className="marketing-calendar-heading">
      <h1>Activity Calendar</h1>
      <div className="marketing-calendar-tools">
        <nav className="marketing-calendar-segment marketing-calendar-views" aria-label="Calendar view">
          {views.map(option => <a key={option} href={calendarUrl(selected, option)} aria-current={option === view ? 'page' : undefined}>{option}</a>)}
        </nav>
        <div className="marketing-calendar-segment marketing-calendar-types" role="group" aria-label="Activity type">
          {quickTypes.map(([value, label]) => <button key={label} type="button" aria-pressed={type === value} onClick={() => setType(value)}>{label}</button>)}
        </div>
        <details className="marketing-calendar-filter">
          <summary className="marketing-calendar-control"><Filter size={15} aria-hidden="true" /> Filter <ChevronDown size={13} aria-hidden="true" /></summary>
          <div className="marketing-calendar-filter-panel">
            <label>Activity type<select value={type} onChange={event => setType(event.target.value)}>
              <option value="">All types</option>
              {activityTypes.map(option => <option key={option}>{option}</option>)}
            </select></label>
            <label>Time<select value={timing} onChange={event => setTiming(event.target.value)}>
              <option value="">Any time</option><option value="all-day">All day</option><option value="timed">Timed activities</option>
            </select></label>
            {(type || timing) && <button type="button" className="marketing-calendar-control" onClick={() => { setType(''); setTiming(''); }}>Clear filters</button>}
          </div>
        </details>
        <button type="button" className="marketing-calendar-primary" aria-haspopup="dialog" disabled={busy} onClick={event => openDialog({ mode: 'new' }, event.currentTarget)}><Plus size={16} aria-hidden="true" /> Add activity</button>
      </div>
    </header>

    <div className="marketing-calendar-layout">
      <section className="marketing-calendar-month" aria-labelledby="calendar-period-heading">
        <header className="marketing-calendar-panel-header">
          <h2 id="calendar-period-heading">{heading}</h2>
          <nav className="marketing-calendar-nav" aria-label="Calendar dates">
            <div className="marketing-calendar-arrows">
              {supportedDate(previous) && <a aria-label={`Previous ${periodName}`} href={calendarUrl(dateKey(previous))}><ChevronLeft size={17} aria-hidden="true" /></a>}
              {supportedDate(next) && <a aria-label={`Next ${periodName}`} href={calendarUrl(dateKey(next))}><ChevronRight size={17} aria-hidden="true" /></a>}
            </div>
            <a href={calendarUrl(today)}>Today</a>
            <input className="marketing-calendar-jump" type="date" aria-label="Jump to date" min="1000-01-01" max="9999-12-31" value={selected}
              onChange={event => {
                const { value, validity } = event.currentTarget;
                if (value && validity.valid && value !== selected) window.location.assign(calendarUrl(value));
              }} />
          </nav>
        </header>
        {(view === 'month' || view === 'week') && <div className="marketing-calendar-grid" data-view={view}>
          {weekdays.map(day => <div key={day} className="marketing-calendar-weekday"><abbr title={day}>{day.slice(0, 3)}</abbr></div>)}
          {Array.from({ length: cellCount }, (_, index) => {
            const date = addDays(gridStart, index);
            if (!supportedDate(date)) return <div key={index} className="marketing-calendar-blank" aria-hidden="true" />;
            const day = dateKey(date);
            const outside = view === 'month' && !day.startsWith(month);
            const entries = byDay.get(day) ?? [];
            const label = `${dayLabel.format(date)}, ${entries.length} ${entries.length === 1 ? 'activity' : 'activities'}`;
            return <div key={day} className="marketing-calendar-day" data-outside={outside || undefined}
              data-selected={day === selected || undefined} data-today={day === today || undefined}>
              {outside ? <a className="marketing-calendar-day-select" href={calendarUrl(day)} aria-label={dayLabel.format(date)} />
                : <button ref={day === selected ? selectedDayButton : undefined} type="button" className="marketing-calendar-day-select"
                  disabled={busy} aria-pressed={day === selected} aria-current={day === today ? 'date' : undefined}
                  aria-label={label} onClick={() => setSelected(day)} />}
              <div className="marketing-calendar-day-head" aria-hidden="true">
                <span className="marketing-calendar-day-number">{date.getUTCDate()}</span>
                {day === today && <span className="marketing-calendar-today">Today</span>}
              </div>
              {entries.length > 0 && <div className="marketing-calendar-previews">
                {entries.slice(0, previewLimit).map(entry => <button key={entry.id} type="button" className="marketing-calendar-preview-title"
                  data-type={entry.activity_type ?? 'Other'} title={entry.title} aria-label={entry.title} aria-haspopup="dialog" onClick={event => showActivity(entry, event.currentTarget)}>
                  {entry.starts_at && <small>{formatTime(entry.starts_at)}</small>}<span>{entry.title}</span>
                </button>)}
                {entries.length > previewLimit && <button type="button" className="marketing-calendar-more" aria-haspopup="dialog" onClick={event => {
                  setSelected(day);
                  openDialog({ mode: 'day' }, event.currentTarget);
                }}>+{entries.length - previewLimit} more</button>}
              </div>}
            </div>;
          })}
        </div>}
        {view === 'day' && <div className="marketing-calendar-period-list">{activityList(agenda)}</div>}
        {view === 'list' && <div className="marketing-calendar-period-list">
          {byDay.size ? Array.from(byDay, ([day, entries]) => <section key={day} className="marketing-calendar-list-day">
            <h3>{dayLabel.format(atUtc(day))}</h3>{activityList(entries)}
          </section>) : activityList([])}
        </div>}
      </section>

      {(view !== 'day' || upcoming.length > 0) && <aside className="marketing-calendar-sidebar" aria-label="Calendar agenda and milestones">
        {view !== 'day' && <section className="marketing-calendar-agenda" aria-labelledby="calendar-agenda-heading">
          <header className="marketing-calendar-panel-header">
            <div>
              <h2 id="calendar-agenda-heading">Day agenda</h2>
              <p>{dayLabel.format(atUtc(selected))}</p>
            </div>
          </header>
          {activityList(agenda)}
        </section>}
        {upcoming.length > 0 && <section className="marketing-calendar-agenda marketing-calendar-milestones" aria-labelledby="calendar-upcoming-heading">
          <header className="marketing-calendar-panel-header"><h2 id="calendar-upcoming-heading">Upcoming milestones</h2></header>
          <ul>
            {upcoming.map(entry => <li key={entry.id}>
              <button type="button" className="marketing-calendar-entry" aria-haspopup="dialog" onClick={event => showActivity(entry, event.currentTarget)}>
                <span className="marketing-calendar-entry-info">
                  <small>{shortDayLabel.format(atUtc(entry.activity_date))} · {activityTime(entry)}</small>
                  <strong>{entry.title}</strong>
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </li>)}
          </ul>
        </section>}
      </aside>}
    </div>

    <Dialog open={dialog !== null} onOpenChange={open => { if (!open && !busy) openDialog(null); }}>
      {dialog && <DialogContent className={`marketing-calendar-dialog${dialog.mode === 'view' ? ' marketing-calendar-detail-dialog' : ''}`} showClose={false}
        onEscapeKeyDown={event => { if (busy) event.preventDefault(); }}
        onInteractOutside={event => { if (busy) event.preventDefault(); }}
        onCloseAutoFocus={event => {
          event.preventDefault();
          (opener.current?.isConnected ? opener.current : selectedDayButton.current)?.focus();
        }}>
        <header className="marketing-calendar-panel-header">
          <div>
            {dialog.mode === 'view' && dialog.activity.activity_type && <span className="marketing-calendar-detail-type">{dialog.activity.activity_type}</span>}
            <DialogTitle ref={dialogHeading} tabIndex={-1}>{dialog.mode === 'new' ? 'Add activity' : dialog.mode === 'edit' ? 'Edit activity'
              : dialog.mode === 'remove' ? 'Remove activity?' : activity?.title ?? 'Day agenda'}</DialogTitle>
            <DialogDescription className={dialog.mode === 'view' ? 'marketing-calendar-detail-date' : undefined}>
              {dialog.mode === 'view' && <CalendarDays size={16} aria-hidden="true" />}
              {dayLabel.format(atUtc(activity?.activity_date ?? selected))}
            </DialogDescription>
          </div>
          <button type="button" className="marketing-calendar-dialog-close" aria-label="Close" disabled={busy}
            onClick={() => openDialog(null)}><X size={20} aria-hidden="true" /></button>
        </header>
        {error && <p className="marketing-calendar-error" role="alert">{error}</p>}
        {(dialog.mode === 'new' || dialog.mode === 'edit') && <form className="marketing-calendar-form" onSubmit={save}>
          <label>Activity name<input name="title" required maxLength={120} autoFocus placeholder="e.g. Holiday promo launch" defaultValue={activity?.title ?? ''} /></label>
          <div className="marketing-calendar-form-row">
            <label>Activity type<select name="activity_type" defaultValue={activity?.activity_type ?? ''}>
              <option value="">Choose a type</option>
              {activityTypes.map(type => <option key={type}>{type}</option>)}
            </select></label>
            <label>Date<input name="activity_date" type="date" required min="1000-01-01" max="9999-12-31" defaultValue={activity?.activity_date ?? selected} /></label>
          </div>
          <fieldset className="marketing-calendar-time-fields">
            <legend>Time <span>(Philippine time)</span></legend>
            <div className="marketing-calendar-form-row">
              <label>Start time<input name="starts_at" type="time" aria-describedby="marketing-time-hint" defaultValue={activity?.starts_at ?? ''} /></label>
              <label>End time<input name="ends_at" type="time" aria-describedby="marketing-time-hint" defaultValue={activity?.ends_at ?? ''} /></label>
            </div>
            <p id="marketing-time-hint">Leave both times blank for an all-day activity.</p>
          </fieldset>
          <label>Location or channel<input name="location" maxLength={160} placeholder="e.g. SM Tarlac or Facebook" defaultValue={activity?.location ?? ''} /></label>
          <label>Notes<textarea name="notes" maxLength={2000} rows={3} placeholder="Add the objective, preparation, or next steps" defaultValue={activity?.notes ?? ''} /></label>
          <div className="marketing-calendar-actions">
            <button type="submit" className="marketing-calendar-primary" disabled={busy}>{busy ? 'Saving…' : 'Save activity'}</button>
            <button type="button" disabled={busy} onClick={() => openDialog(activity ? { mode: 'view', activity } : null)}>Cancel</button>
          </div>
        </form>}
        {dialog.mode === 'day' && <div className="marketing-calendar-dialog-body">
          {agenda.length ? <ul className="marketing-calendar-dialog-entries">
            {agenda.map(entry => <li key={entry.id}>
              <button className="marketing-calendar-entry" type="button" onClick={() => openDialog({ mode: 'view', activity: entry })}>
                <span>{entry.title}</span><ChevronRight size={16} aria-hidden="true" />
              </button>
            </li>)}
          </ul> : <p>No activities scheduled.</p>}
          <div className="marketing-calendar-actions"><button type="button" className="marketing-calendar-primary" onClick={() => openDialog({ mode: 'new' })}>Add activity</button></div>
        </div>}
        {dialog.mode === 'view' && <>
          <div className="marketing-calendar-detail-body">
            <dl className="marketing-calendar-details">
              <div>
                <dt><Clock3 className="marketing-calendar-detail-icon" size={19} aria-hidden="true" /> Time</dt>
                <dd>{activityTime(dialog.activity)}{dialog.activity.starts_at && <small>Philippine time</small>}</dd>
              </div>
              {dialog.activity.location && <div>
                <dt><MapPin className="marketing-calendar-detail-icon" size={19} aria-hidden="true" /> Location or channel</dt>
                <dd>{dialog.activity.location}</dd>
              </div>}
            </dl>
            {dialog.activity.notes && <section className="marketing-calendar-detail-notes" aria-labelledby="marketing-calendar-notes-heading">
              <h3 id="marketing-calendar-notes-heading">Notes</h3>
              <p>{dialog.activity.notes}</p>
            </section>}
          </div>
          {(agenda.length > 1 || dialog.activity.editable) && <footer className="marketing-calendar-actions marketing-calendar-detail-footer">
            {agenda.length > 1 && <button type="button" onClick={() => openDialog({ mode: 'day' })}>Day agenda</button>}
            {dialog.activity.editable && <>
              <button type="button" className="marketing-calendar-detail-remove" onClick={() => openDialog({ mode: 'remove', activity: dialog.activity })}>
                <Trash2 size={16} aria-hidden="true" /> Remove
              </button>
              <button type="button" className="marketing-calendar-primary" onClick={() => openDialog({ mode: 'edit', activity: dialog.activity })}>
                <Pencil size={16} aria-hidden="true" /> Edit activity
              </button>
            </>}
          </footer>}
        </>}
        {dialog.mode === 'remove' && <div className="marketing-calendar-dialog-body">
          <p>Remove “{dialog.activity.title}” from the Marketing calendar?</p>
          <div className="marketing-calendar-actions">
            <button type="button" disabled={busy} onClick={() => openDialog({ mode: 'view', activity: dialog.activity })}>Cancel</button>
            <button type="button" className="marketing-calendar-danger" disabled={busy} onClick={() => void remove(dialog.activity)}>{busy ? 'Removing…' : 'Remove activity'}</button>
          </div>
        </div>}
      </DialogContent>}
    </Dialog>
  </div>;
}
