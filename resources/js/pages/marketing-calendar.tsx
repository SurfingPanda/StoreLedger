import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, MapPin, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { post, RequestError, type AppData, type MarketingActivity } from '@/lib/auth';
import '../../css/marketing-calendar.css';

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const monthLabel = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeZone: 'UTC' });
const timeLabel = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
const shortDayLabel = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const dateKey = (date: Date) => date.toISOString().slice(0, 10);
const atUtc = (value: string) => new Date(`${value}T00:00:00Z`);
const formatTime = (value: string) => timeLabel.format(new Date(`2000-01-01T${value}:00Z`));

function activityTime(activity: MarketingActivity) {
  if (!activity.starts_at) return 'All day';
  const start = formatTime(activity.starts_at);
  return activity.ends_at ? `${start} – ${formatTime(activity.ends_at)}` : start;
}

type CalendarDialog = { mode: 'new' | 'day' } | { mode: 'view' | 'edit' | 'remove'; activity: MarketingActivity };

export default function MarketingCalendar({ data }: { data: AppData }) {
  const { month, today, activities, activityTypes } = data.marketingCalendar!;
  const firstDay = atUtc(`${month}-01`);
  const year = firstDay.getUTCFullYear();
  const monthIndex = firstDay.getUTCMonth();
  const offset = (firstDay.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const cellCount = Math.ceil((offset + daysInMonth) / 7) * 7;
  const [selected, setSelected] = useState(() => {
    const day = new URLSearchParams(window.location.search).get('day');
    if (day && /^\d{4}-\d{2}-\d{2}$/.test(day) && day.startsWith(month) && Number(day.slice(-2)) >= 1 && Number(day.slice(-2)) <= daysInMonth) return day;
    return today.startsWith(month) ? today : `${month}-01`;
  });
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
  const orderedActivities = [...activities].sort((a, b) =>
    a.activity_date.localeCompare(b.activity_date) || (a.starts_at ?? '').localeCompare(b.starts_at ?? '')
  );
  for (const activity of orderedActivities) {
    const group = byDay.get(activity.activity_date) ?? [];
    group.push(activity);
    byDay.set(activity.activity_date, group);
  }
  const agenda = byDay.get(selected) ?? [];
  const upcoming = orderedActivities.filter(entry => entry.activity_date > selected).slice(0, 3);
  const previous = new Date(Date.UTC(year, monthIndex - 1, 1));
  const next = new Date(Date.UTC(year, monthIndex + 1, 1));

  function calendarUrl(day: string, selectDay = true) {
    const url = new URL(data.urls.marketingCalendar, window.location.href);
    url.searchParams.set('month', day.slice(0, 7));
    if (selectDay) url.searchParams.set('day', day);
    return url.toString();
  }

  function openDialog(next: CalendarDialog | null, trigger?: HTMLButtonElement) {
    if (trigger) opener.current = trigger;
    setError('');
    setDialog(next);
  }

  function openDay(day: string, entries: MarketingActivity[], trigger: HTMLButtonElement) {
    setSelected(day);
    openDialog(entries.length === 1 ? { mode: 'view', activity: entries[0] } : { mode: 'day' }, trigger);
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
      window.location.assign(calendarUrl(saved.activity_date));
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

  return <div className="marketing-calendar">
    <header className="marketing-calendar-heading">
      <h1>Activity Calendar</h1>
      <button type="button" className="marketing-calendar-primary" aria-haspopup="dialog" disabled={busy} onClick={event => openDialog({ mode: 'new' }, event.currentTarget)}><Plus size={18} aria-hidden="true" /> Add activity</button>
    </header>

    <div className="marketing-calendar-layout">
      <section className="marketing-calendar-month" aria-labelledby="calendar-month-heading">
        <header className="marketing-calendar-panel-header">
          <h2 id="calendar-month-heading">{monthLabel.format(firstDay)}</h2>
          <nav className="marketing-calendar-nav" aria-label="Calendar months">
            <div className="marketing-calendar-arrows">
              {previous.getUTCFullYear() >= 1000 && <a aria-label="Previous month" href={calendarUrl(dateKey(previous), false)}><ChevronLeft size={19} aria-hidden="true" /></a>}
              {next.getUTCFullYear() <= 9999 && <a aria-label="Next month" href={calendarUrl(dateKey(next), false)}><ChevronRight size={19} aria-hidden="true" /></a>}
            </div>
            <a href={calendarUrl(today)}>Today</a>
          </nav>
        </header>
        <div className="marketing-calendar-grid">
          {weekdays.map(day => <div key={day} className="marketing-calendar-weekday"><abbr title={day}>{day.slice(0, 3)}</abbr></div>)}
          {Array.from({ length: cellCount }, (_, index) => {
            const number = index - offset + 1;
            if (number < 1 || number > daysInMonth) return <div key={index} className="marketing-calendar-blank" aria-hidden="true" />;
            const day = `${month}-${String(number).padStart(2, '0')}`;
            const entries = byDay.get(day) ?? [];
            return <button key={index} ref={day === selected ? selectedDayButton : undefined} type="button" className="marketing-calendar-day"
              disabled={busy} aria-pressed={day === selected} aria-current={day === today ? 'date' : undefined}
              aria-label={`${dayLabel.format(atUtc(day))}, ${entries.length} ${entries.length === 1 ? 'activity' : 'activities'}`}
              aria-haspopup="dialog" onClick={event => openDay(day, entries, event.currentTarget)}>
              <span className="marketing-calendar-day-number">{number}</span>
              {entries.length > 0 && <span className="marketing-calendar-previews" aria-hidden="true">
                {entries.slice(0, 2).map(entry => <span key={entry.id} className="marketing-calendar-preview-title">{entry.title}</span>)}
                {entries.length > 2 && <small>+{entries.length - 2} more</small>}
              </span>}
            </button>;
          })}
        </div>
      </section>

      <div className="marketing-calendar-sidebar">
        <section className="marketing-calendar-agenda" aria-labelledby="calendar-agenda-heading">
          <header className="marketing-calendar-panel-header">
            <div>
              <h2 id="calendar-agenda-heading">Day agenda</h2>
              <p>{dayLabel.format(atUtc(selected))}</p>
            </div>
            <button type="button" className="marketing-calendar-agenda-add" aria-label="Add activity for the selected day" aria-haspopup="dialog"
              onClick={event => openDialog({ mode: 'new' }, event.currentTarget)}><Plus size={19} aria-hidden="true" /></button>
          </header>
          {agenda.length ? <ul className="marketing-calendar-agenda-list">
            {agenda.map(entry => <li key={entry.id}>
              <button type="button" className="marketing-calendar-entry" aria-haspopup="dialog"
                onClick={event => openDialog({ mode: 'view', activity: entry }, event.currentTarget)}>
                <span className="marketing-calendar-entry-info">
                  <strong>{entry.title}</strong>
                  <small><Clock3 size={14} aria-hidden="true" /> {activityTime(entry)}{entry.activity_type && ` · ${entry.activity_type}`}</small>
                  {entry.location && <small><MapPin size={14} aria-hidden="true" /> {entry.location}</small>}
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </li>)}
          </ul> : <div className="marketing-calendar-empty"><CalendarDays size={22} aria-hidden="true" /><p>No activities scheduled.</p></div>}
        </section>
        {upcoming.length > 0 && <section className="marketing-calendar-agenda" aria-labelledby="calendar-upcoming-heading">
          <header className="marketing-calendar-panel-header"><h2 id="calendar-upcoming-heading">Later this month</h2></header>
          <ul className="marketing-calendar-agenda-list">
            {upcoming.map(entry => <li key={entry.id}>
              <button type="button" className="marketing-calendar-entry" aria-haspopup="dialog" onClick={event => {
                setSelected(entry.activity_date);
                openDialog({ mode: 'view', activity: entry }, event.currentTarget);
              }}>
                <span className="marketing-calendar-entry-info">
                  <strong>{entry.title}</strong>
                  <small>{shortDayLabel.format(atUtc(entry.activity_date))} · {activityTime(entry)}</small>
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </li>)}
          </ul>
        </section>}
      </div>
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
