import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Pencil, Plus, Upload } from 'lucide-react';
import DuplicateBills from '@/components/duplicate-bills';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { post, RequestError, type DuplicateBill } from '@/lib/auth';

export type InternetSoaRecord = {
  id: number;
  store_name: string;
  amount: string;
  workflow_version: number;
  due_date?: string;
  purchase_request_number?: string | null;
  purchase_request_name?: string | null;
  attachment_name?: string;
};
type Candidate = Pick<InternetSoaRecord, 'id' | 'store_name' | 'amount' | 'workflow_version'> & { provider: string | null };
type Candidates = { period: string; max_uploads: number; records: Candidate[] };

const fileTypes = '.pdf,.jpg,.jpeg,.png';

export default function InternetSoaEditor({ mode, record, recordsUrl, onClose, onSaved, focusStorePicker = false }: {
  mode: 'attach' | 'edit';
  record: InternetSoaRecord;
  recordsUrl: string;
  onClose: () => void;
  onSaved: (message: string) => void;
  focusStorePicker?: boolean;
}) {
  const isAttach = mode === 'attach';
  const url = `${recordsUrl}/${record.id}/${isAttach ? 'statement-batch' : 'edit'}`;
  const [candidates, setCandidates] = useState<Candidates>();
  const [selected, setSelected] = useState([record.id]);
  const [next, setNext] = useState('');
  const [loadError, setLoadError] = useState('');
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const [error, setError] = useState('');
  const [duplicates, setDuplicates] = useState<DuplicateBill[]>([]);
  const storePicker = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    if (!isAttach) return;
    const controller = new AbortController();
    setLoadError('');
    fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error(response.status === 409
          ? 'This request is no longer awaiting an SOA. Refresh the records.'
          : 'Could not load requests for this billing month.');
        return response.json() as Promise<Candidates>;
      })
      .then(result => {
        if (controller.signal.aborted) return;
        if (!result.records.some(item => item.id === record.id)) {
          setLoadError('This request is no longer awaiting an SOA. Refresh the records.');
          return;
        }
        setCandidates(result);
      })
      .catch(error => { if (!controller.signal.aborted) setLoadError(error.message); });
    return () => controller.abort();
  }, [isAttach, record.id, retry, url]);

  useEffect(() => {
    if (focusStorePicker && candidates) storePicker.current?.focus();
  }, [focusStorePicker, candidates]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || (isAttach && !candidates)) return;
    const values = new FormData(event.currentTarget);
    for (const field of ['soa', 'purchase_request']) {
      const file = values.get(field);
      if (file instanceof File && file.name) values.set(`has_${field}`, '1');
    }

    busy.current = true;
    setSaving(true);
    setError('');
    setDuplicates([]);
    try {
      onSaved((await post<{ message: string }>(url, values)).message);
    } catch (error) {
      setError(error instanceof RequestError ? Object.values(error.errors).flat().join(' ') || error.message : 'Could not save. Please try again.');
      if (error instanceof RequestError) setDuplicates(error.duplicates);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const available = candidates?.records.filter(item => !selected.includes(item.id)) ?? [];
  const canAdd = !!candidates && selected.length < candidates.max_uploads && available.length > 0;
  const Icon = isAttach ? Upload : Pencil;

  return <Dialog open onOpenChange={open => { if (!open && !busy.current) onClose(); }}>
    <DialogContent showClose={false} className="user-editor request-entry-editor">
      <div className="user-editor-header">
        <div className="user-editor-heading">
          <span className="user-editor-symbol"><Icon size={23} aria-hidden="true" /></span>
          <DialogTitle className="user-editor-title">{isAttach ? 'Attach SOA' : 'Edit Internet SOA'}</DialogTitle>
        </div>
        <DialogDescription>
          {isAttach
            ? `Attach the statement for ${record.store_name}${candidates ? ` and other pending stores for ${candidates.period}` : ''}.`
            : `Update billing details and attachments for ${record.store_name}.`}
        </DialogDescription>
      </div>
      <form onSubmit={save} className="user-editor-form" aria-busy={saving}>
        <div className="user-editor-body">
          <DuplicateBills module="internet-soa" matches={duplicates} />
          {error && <div className="form-alert" role="alert">{error}</div>}
          <fieldset className="soa-form-fields" disabled={saving}>
            {isAttach ? <>
              {loadError && <div className="form-alert" role="alert">{loadError} <Button type="button" size="sm" variant="outline" onClick={() => setRetry(value => value + 1)}>Retry</Button></div>}
              {!candidates && !loadError && <p role="status">Loading pending statements…</p>}
              {selected.map((id, index) => {
                const item = candidates?.records.find(candidate => candidate.id === id);
                if (!item) return null;
                const field = (name: string) => `entries[${index}][${name}]`;
                return <section key={id} className="user-form-section" aria-labelledby={`attach-store-${id}`}>
                  <div className="user-form-section-heading">
                    <h3 id={`attach-store-${id}`}>{item.store_name}{item.provider ? ` · ${item.provider}` : ''}</h3>
                    {id !== record.id && <Button className="ml-auto" type="button" size="sm" variant="outline" aria-label={`Remove ${item.store_name}`} onClick={() => setSelected(items => items.filter(itemId => itemId !== id))}>Remove</Button>}
                  </div>
                  <input type="hidden" name={field('id')} value={id} />
                  <input type="hidden" name={field('workflow_version')} value={item.workflow_version} />
                  <div className="user-form-grid">
                    <div className="field-group">
                      <label htmlFor={`attach-amount-${id}`}>Actual amount (PHP)</label>
                      <Input id={`attach-amount-${id}`} name={field('amount')} type="number" min="0.01" max="9999999999.99" step="0.01" defaultValue={item.amount} required />
                    </div>
                    <div className="field-group">
                      <label htmlFor={`attach-file-${id}`}>Statement of account</label>
                      <Input id={`attach-file-${id}`} name={field('soa')} type="file" accept={fileTypes} required />
                    </div>
                  </div>
                </section>;
              })}
              {canAdd && <div className="field-group">
                <label htmlFor="attach-add-store">Additional store</label>
                <div className="flex items-center gap-2">
                  <select ref={storePicker} className="min-w-0 flex-1" id="attach-add-store" value={next} onChange={event => setNext(event.target.value)}>
                    <option value="">Choose a store</option>
                    {available.map(item => <option key={item.id} value={item.id}>{item.store_name}{item.provider ? ` / ${item.provider}` : ''} (#{item.id})</option>)}
                  </select>
                  <Button className="shrink-0" type="button" variant="outline" disabled={!next} onClick={() => { setSelected(items => [...items, Number(next)]); setNext(''); }}><Plus size={16} />Add store</Button>
                </div>
              </div>}
              {candidates && !canAdd && <p className="pos-save-hint">{available.length
                ? `You can attach up to ${candidates.max_uploads} statements at a time.`
                : 'All pending stores for this billing month are included.'}</p>}
            </> : <>
              <input type="hidden" name="workflow_version" value={record.workflow_version} />
              <div className="user-form-grid">
                <div className="field-group">
                  <label htmlFor="internet-edit-due">Due date</label>
                  <Input id="internet-edit-due" name="due_date" type="date" defaultValue={record.due_date} min="1000-01-01" max="9999-12-31" required />
                </div>
                <div className="field-group">
                  <label htmlFor="internet-edit-amount">Amount (PHP)</label>
                  <Input id="internet-edit-amount" name="amount" type="number" min="0.01" max="9999999999.99" step="0.01" defaultValue={record.amount} required />
                </div>
                <div className="field-group">
                  <label htmlFor="internet-edit-pr-number">PR number</label>
                  <Input id="internet-edit-pr-number" name="purchase_request_number" inputMode="numeric" pattern="[0-9]{1,8}" maxLength={8} defaultValue={record.purchase_request_number ?? ''} />
                </div>
                <div className="field-group">
                  <label htmlFor="internet-edit-pr">Purchase request file (optional)</label>
                  <Input id="internet-edit-pr" name="purchase_request" type="file" accept={fileTypes} />
                  {record.purchase_request_name && <p className="pos-save-hint">Current file: {record.purchase_request_name}</p>}
                </div>
                <div className="field-group">
                  <label htmlFor="internet-edit-soa">Statement of account (optional)</label>
                  <Input id="internet-edit-soa" name="soa" type="file" accept={fileTypes} />
                  <p className="pos-save-hint">{record.attachment_name ? `Current file: ${record.attachment_name}` : 'Attaching a statement sends this request to Accounting.'}</p>
                </div>
              </div>
            </>}
            {(!isAttach || candidates) && <p className="pos-save-hint">PDF, JPG, or PNG up to 10 MB per file.</p>}
          </fieldset>
        </div>
        <div className="user-editor-footer"><div className="ml-auto">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" disabled={saving || (isAttach && !candidates)}>
            {saving ? 'Saving…' : isAttach ? `Attach ${selected.length === 1 ? 'SOA' : 'SOAs'} & send to Accounting` : 'Save changes'}
          </Button>
        </div></div>
      </form>
    </DialogContent>
  </Dialog>;
}
