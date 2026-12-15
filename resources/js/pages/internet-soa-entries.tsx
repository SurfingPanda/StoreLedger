import { useEffect, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { LoaderCircle, Plus } from 'lucide-react';
import DuplicateBills from '@/components/duplicate-bills';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { post, RequestError, type DuplicateBill } from '@/lib/auth';
import type { BillingAccount, DirectoryData } from '@/pages/directory';

type Entry = { id: number; storeId: string; accountId: string; dueDate: string; collapsed: boolean };
type UsedEntries = { store_ids: number[]; billing_account_ids: number[] };
export type InternetSoaSaveResult = { message: string; status?: 'awaiting_soa' | 'awaiting_voucher' | 'all' };
const billingMonthPattern = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/;
const billingYearFormat = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Manila' });

function blankEntry(id: number): Entry {
  return { id, storeId: '', accountId: '', dueDate: '', collapsed: false };
}

function accountDueDate(period: string, account?: BillingAccount): string {
  const dueDay = account?.due_day ?? account?.automatic_creation_day;
  if (!dueDay || !billingMonthPattern.test(period)) return '';
  const [year, month] = period.split('-').map(Number);
  const monthOffset = Number(account?.automatic_creation_day) > dueDay ? 1 : 0;
  const lastDay = new Date(Date.UTC(year, month + monthOffset, 0));
  const dueYear = lastDay.getUTCFullYear();
  if (dueYear > 9999) return '';
  const dueMonth = String(lastDay.getUTCMonth() + 1).padStart(2, '0');
  const day = String(Math.min(dueDay, lastDay.getUTCDate())).padStart(2, '0');
  return `${dueYear}-${dueMonth}-${day}`;
}

async function loadEntries<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { headers: { Accept: 'application/json' }, signal });
  if (!response.ok) throw new Error('Could not load billing accounts.');
  return response.json();
}

export default function InternetSoaEntries({ recordsUrl, directoryRecordsUrl, directoryUrl, onSaved, onClose, onSaving }: {
  recordsUrl: string;
  directoryRecordsUrl: string;
  directoryUrl: string;
  onSaved: (result: InternetSoaSaveResult) => void;
  onClose: () => void;
  onSaving: (saving: boolean) => void;
}) {
  const [period, setPeriod] = useState('');
  const [purchaseRequestNumber, setPurchaseRequestNumber] = useState('');
  const [purchaseRequestSet, setPurchaseRequestSet] = useState(false);
  const purchaseRequestInput = useRef<HTMLInputElement>(null);
  const [entries, setEntries] = useState<Entry[]>([blankEntry(1)]);
  const nextEntryId = useRef(2);
  const [directory, setDirectory] = useState<DirectoryData>();
  const [used, setUsed] = useState<{ period: string; entries: UsedEntries }>();
  const [directoryError, setDirectoryError] = useState(false);
  const [availabilityError, setAvailabilityError] = useState(false);
  const [directoryRetry, setDirectoryRetry] = useState(0);
  const [availabilityRetry, setAvailabilityRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [saveError, setSaveError] = useState('');
  const [duplicates, setDuplicates] = useState<DuplicateBill[]>([]);
  const minimumBillingMonth = `${billingYearFormat.format(new Date())}-01`;
  const hasValidMonth = billingMonthPattern.test(period);
  const isPastYear = hasValidMonth && period < minimumBillingMonth;
  const canCheckAvailability = hasValidMonth && !isPastYear;

  useEffect(() => {
    const controller = new AbortController();
    setDirectoryError(false);
    loadEntries<DirectoryData>(directoryRecordsUrl, controller.signal).then(setDirectory).catch(() => {
      if (!controller.signal.aborted) setDirectoryError(true);
    });
    return () => controller.abort();
  }, [directoryRecordsUrl, directoryRetry]);

  useEffect(() => {
    if (!canCheckAvailability) return;
    const controller = new AbortController();
    setAvailabilityError(false);
    const query = new URLSearchParams({ billing_period: period });
    loadEntries<UsedEntries>(`${recordsUrl}/availability?${query}`, controller.signal)
      .then(result => { if (!controller.signal.aborted) setUsed({ period, entries: result }); })
      .catch(() => { if (!controller.signal.aborted) setAvailabilityError(true); });
    return () => controller.abort();
  }, [recordsUrl, period, availabilityRetry, canCheckAvailability]);

  const availability = canCheckAvailability && used?.period === period ? used.entries : undefined;
  const available = !!directory && !!availability;
  const usedStores = new Set(availability?.store_ids.map(String));
  const usedAccounts = new Set(availability?.billing_account_ids.map(String));
  const accounts = directory?.accounts.filter(account => account.module === 'internet-soa'
    && account.is_active && account.store.is_active && account.supplier.is_active) ?? [];
  const stores = directory?.stores.filter(store => accounts.some(account => account.store_id === store.id)) ?? [];
  const eligibleStores = stores.filter(store => !usedStores.has(String(store.id))
    && accounts.some(account => account.store_id === store.id && !usedAccounts.has(String(account.id))));

  function changePeriod(value: string) {
    setPeriod(value);
    setUsed(undefined);
    setAvailabilityError(false);
    setErrors({});
    setSaveError('');
    setEntries(current => current.map(entry => {
      const account = accounts.find(account => String(account.id) === entry.accountId);
      return account?.due_day || account?.automatic_creation_day ? { ...entry, dueDate: accountDueDate(value, account) } : entry;
    }));
  }

  function changeEntry(id: number, updates: Partial<Entry>) {
    setEntries(current => current.map(entry => entry.id === id ? { ...entry, ...updates } : entry));
  }

  function changePurchaseRequest(value: string, inputType?: string) {
    if (/[^0-9]/.test(value)) return;
    const digits = value.replace(/^0+(?=[0-9])/, '');
    if (digits.length > 8) return;

    const deletedLastDigit = inputType?.startsWith('delete') && digits === '0' && value.length < 8;
    setPurchaseRequestNumber(digits && !deletedLastDigit ? digits.padStart(8, '0') : '');
  }

  function togglePurchaseRequest() {
    if (purchaseRequestSet) {
      setPurchaseRequestSet(false);
      purchaseRequestInput.current?.focus();
      return;
    }

    if (purchaseRequestNumber) setPurchaseRequestSet(true);
  }

  function addEntry() {
    if (!canAddEntry || savingRef.current) return;
    const entry = blankEntry(nextEntryId.current++);
    setEntries(current => [
      ...current.map(previous => ({ ...previous, collapsed: true })),
      entry,
    ]);
  }

  function removeEntry(id: number) {
    setEntries(current => current.filter(entry => entry.id !== id));
    setErrors({});
    setSaveError('');
  }

  const selectedAccounts = entries.map(entry => {
    if (usedStores.has(entry.storeId) || usedAccounts.has(entry.accountId)) return undefined;
    return accounts.find(account => String(account.id) === entry.accountId && String(account.store_id) === entry.storeId);
  });
  const hasStoreAndAccountSelections = purchaseRequestSet && available && selectedAccounts.every(Boolean);
  const hasRoomForAnotherStore = entries.length < eligibleStores.length;
  const canAddEntry = hasStoreAndAccountSelections && hasRoomForAnotherStore;
  const canSave = hasStoreAndAccountSelections && selectedAccounts.every(account => Number(account?.amount) > 0);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current || !canSave) return;
    savingRef.current = true;
    setSaving(true);
    onSaving(true);
    setErrors({});
    setSaveError('');
    setDuplicates([]);
    try {
      const values = new FormData(event.currentTarget);
      const purchaseRequest = values.get('purchase_request');
      if (purchaseRequest instanceof File && purchaseRequest.name) values.set('has_purchase_request', '1');
      entries.forEach((_, index) => {
        const statement = values.get(`entries[${index}][soa]`);
        if (statement instanceof File && statement.name) values.set(`entries[${index}][has_soa]`, '1');
      });
      onSaved(await post<InternetSoaSaveResult>(`${recordsUrl}/batch`, values));
    } catch (error) {
      if (error instanceof RequestError) {
        setErrors(error.errors);
        setDuplicates(error.duplicates);
        setSaveError(Object.keys(error.errors).length ? '' : error.message);
        if (Object.keys(error.errors).some(key => /^entries\.\d+\.store_id$/.test(key))) {
          setUsed(undefined);
          setAvailabilityRetry(value => value + 1);
        }
      } else {
        setSaveError('Could not confirm the requests. Please try again.');
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
      onSaving(false);
    }
  }

  const formErrors = Object.entries(errors).filter(([field]) => !/^entries\.\d+\./.test(field)).flatMap(([, messages]) => messages);

  return <form onSubmit={save} aria-busy={saving} className="user-editor-form">
    <div className="user-editor-body">
      <DuplicateBills module="internet-soa" matches={duplicates} />
      {saveError && <div className="form-alert" role="alert">{saveError}</div>}
      {formErrors.length > 0 && <div className="form-alert" role="alert">{formErrors.join(' ')}</div>}
      <fieldset className="soa-form-fields" disabled={saving}>
        <div className="internet-batch-header">
          <div className="field-group">
            <label htmlFor="internet-billing-period">Billing month *</label>
            <Input id="internet-billing-period" name="billing_period" type="month" min={minimumBillingMonth} max="9999-12" required value={period} aria-invalid={isPastYear || undefined} aria-describedby={isPastYear ? 'internet-billing-period-error' : undefined} onChange={event => changePeriod(event.target.value)} />
            {isPastYear && <p id="internet-billing-period-error" className="field-error" role="alert">Choose a billing month in the current year or later.</p>}
          </div>
          <div className="field-group">
            <label htmlFor="internet-pr-number">PR# *</label>
            <div className="internet-pr-control">
              <Input
                ref={purchaseRequestInput}
                id="internet-pr-number"
                name="purchase_request_number"
                inputMode="numeric"
                pattern="[0-9]{8}"
                placeholder="0000000"
                required
                readOnly={purchaseRequestSet}
                value={purchaseRequestNumber}
                onChange={event => changePurchaseRequest(event.target.value, (event.nativeEvent as InputEvent).inputType)}
                onKeyDown={event => {
                  if (event.key === 'Enter' && !purchaseRequestSet && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    togglePurchaseRequest();
                  }
                }}
              />
              <Button type="button" variant={purchaseRequestSet ? 'outline' : 'default'} onClick={togglePurchaseRequest} disabled={!purchaseRequestNumber} aria-controls="internet-batch-stores" aria-expanded={purchaseRequestSet}>{purchaseRequestSet ? 'Unset' : 'Set'}</Button>
            </div>
          </div>
        </div>
        {!purchaseRequestSet && <p className="pos-save-hint">Set the PR number to enter store details.</p>}
        {purchaseRequestSet && <div className="field-group request-upload-field">
          <label htmlFor="internet-pr-attachment"><span>Attach PR# (optional)</span></label>
          <Input id="internet-pr-attachment" name="purchase_request" type="file" accept=".pdf,.jpg,.jpeg,.png" aria-describedby="internet-pr-attachment-hint" />
          <p id="internet-pr-attachment-hint" className="pos-save-hint">This file is saved with every store in this batch.</p>
        </div>}
        <fieldset id="internet-batch-stores" hidden={!purchaseRequestSet} disabled={!purchaseRequestSet}>
          <p className="pos-save-hint">Each store and supplier account can be used once per billing month.</p>
          {directoryError && <div className="form-alert" role="alert">Could not load the directory. <Button type="button" size="sm" variant="outline" onClick={() => setDirectoryRetry(value => value + 1)}>Retry</Button></div>}
          {availabilityError && <div className="form-alert" role="alert">Could not check which accounts are already saved. <Button type="button" size="sm" variant="outline" onClick={() => setAvailabilityRetry(value => value + 1)}>Retry</Button></div>}
          {entries.map((entry, index) => {
            const field = (name: string) => `entries[${index}][${name}]`;
            const id = (name: string) => `internet-entry-${entry.id}-${name}`;
            const selectedAccount = accounts.find(account => String(account.id) === entry.accountId);
            const selectedIsUsed = usedStores.has(entry.storeId) || usedAccounts.has(entry.accountId);
            const rowErrors = Object.entries(errors).filter(([key]) => key.startsWith(`entries.${index}.`)).flatMap(([, messages]) => messages);
            const availableStores = stores.filter(store => String(store.id) === entry.storeId || (
              eligibleStores.includes(store) && !entries.some(other => other.storeId === String(store.id))
            ));
            const availableAccounts = accounts.filter(account => String(account.store_id) === entry.storeId && (
              String(account.id) === entry.accountId || (!usedAccounts.has(String(account.id)) && !entries.some(other => other.accountId === String(account.id)))
            ));

            return <section className="user-form-section" key={entry.id} aria-labelledby={id('title')}>
              <div className="user-form-section-heading">
                <h3 id={id('title')}>Store {index + 1}</h3>
                <div className="ml-auto flex gap-2">
                  <Button type="button" size="sm" variant="outline" aria-controls={id('details')} aria-expanded={!entry.collapsed} aria-label={`${entry.collapsed ? 'Unhide' : 'Hide'} store ${index + 1}`} onClick={() => changeEntry(entry.id, { collapsed: !entry.collapsed })}>{entry.collapsed ? 'Unhide' : 'Hide'}</Button>
                  {entries.length > 1 && <Button type="button" size="sm" variant="outline" aria-label={`Remove store ${index + 1}`} onClick={() => removeEntry(entry.id)}>Remove</Button>}
                </div>
              </div>
              {rowErrors.length > 0 && <div className="form-alert" role="alert">{rowErrors.join(' ')}</div>}
              {selectedIsUsed && <p className="field-error" role="alert">This store or supplier account is already saved for this month. Choose another store.</p>}
              <div id={id('details')} className={entry.collapsed ? 'hidden' : 'user-form-grid'} hidden={entry.collapsed} onInvalidCapture={() => {
                // Reveal an invalid field before the browser attempts to focus it.
                if (entry.collapsed) flushSync(() => changeEntry(entry.id, { collapsed: false }));
              }}>
                <div className="field-group">
                  <label htmlFor={id('store')}>Store *</label>
                  <select id={id('store')} name={field('store_id')} value={entry.storeId} disabled={!available} required onChange={event => changeEntry(entry.id, { storeId: event.target.value, accountId: '', dueDate: '' })}>
                    <option value="">{!canCheckAvailability ? 'Choose a valid billing month first' : !available ? 'Checking available stores...' : availableStores.length ? 'Choose store' : 'No available stores'}</option>
                    {availableStores.map(store => <option key={store.id} value={store.id} disabled={usedStores.has(String(store.id))}>{store.code} / {store.name}</option>)}
                  </select>
                </div>
                <div className="field-group">
                  <label htmlFor={id('account')}>Supplier account *</label>
                  <select id={id('account')} name={field('billing_account_id')} value={entry.accountId} disabled={!available || !entry.storeId || usedStores.has(entry.storeId)} required onChange={event => {
                    const account = availableAccounts.find(account => String(account.id) === event.target.value);
                    changeEntry(entry.id, { accountId: event.target.value, dueDate: accountDueDate(period, account) });
                  }}>
                    <option value="">Choose account</option>
                    {availableAccounts.map(account => <option key={account.id} value={account.id} disabled={usedAccounts.has(String(account.id))}>{account.supplier.name} / {account.account_number || 'No account number'}</option>)}
                  </select>
                </div>
                <div className="field-group">
                  <label htmlFor={id('date')}>Due date *</label>
                  <Input id={id('date')} name={field('due_date')} type="date" min="1000-01-01" max="9999-12-31" required value={entry.dueDate} onChange={event => changeEntry(entry.id, { dueDate: event.target.value })} />
                </div>
                <div className="field-group">
                  <label htmlFor={id('amount')}>Amount (PHP)</label>
                  <Input id={id('amount')} type="number" value={selectedAccount?.amount ?? ''} readOnly />
                  {selectedAccount && !(Number(selectedAccount.amount) > 0) && <p className="field-error">Set a positive amount in Stores &amp; suppliers before saving.</p>}
                </div>
                <div className="field-group request-upload-field">
                  <label htmlFor={id('soa')}><span>Statement of account (optional)</span></label>
                  <Input id={id('soa')} name={field('soa')} type="file" accept=".pdf,.jpg,.jpeg,.png" />
                </div>
              </div>
            </section>;
          })}
          <Button type="button" variant="outline" onClick={addEntry} disabled={!canAddEntry} aria-describedby={available && !canAddEntry ? 'internet-add-request-hint' : undefined}><Plus size={16} />Add another request</Button>
          {available && !canAddEntry && <p id="internet-add-request-hint" className="pos-save-hint">{hasRoomForAnotherStore ? 'Select a store and supplier account for each request before adding another.' : 'There are no more available stores for this billing month.'}</p>}
          <p className="pos-save-hint">Attachments accept PDF, JPG, or PNG up to 10 MB each. Requests without a statement stay in Awaiting PR.</p>
          <p className="pos-save-hint">Missing a store or supplier account? <a href={directoryUrl} target="_blank" rel="noreferrer">Open Stores &amp; suppliers</a> and reopen this form after saving.</p>
        </fieldset>
      </fieldset>
    </div>
    <div className="user-editor-footer"><div className="ml-auto">
      <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
      <Button type="submit" disabled={saving || !canSave}>{saving ? <><LoaderCircle size={15} className="animate-spin" />Saving...</> : entries.length === 1 ? 'Save SOA' : 'Save SOAs'}</Button>
    </div></div>
  </form>;
}
