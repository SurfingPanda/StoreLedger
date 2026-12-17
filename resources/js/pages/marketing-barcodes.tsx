import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Barcode, Copy, Download, Package, Tags, CheckSquare, Plus, Printer, RotateCw, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { post } from '@/lib/auth';
import '../../css/marketing-barcodes.css';

type ProductCategory = 'bw' | 'asset';
type BarcodePageData = {
  urls: { marketingBarcodes: string };
  barcodePrefixes: Record<ProductCategory, string>;
  barcodeCategories: Record<string, string>;
};
type ProductRow = { key: number; category: ProductCategory; barcode_value: string; product_id: string; label: string };
type BarcodeRecord = { id: number; barcode_value: string; product_id: string; label: string | null; category: string; created_at: string | null; creator_name: string | null };
const barcodeDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: '2-digit', year: 'numeric', timeZone: 'Asia/Manila' });
type Registry = { data: BarcodeRecord[]; last_page: number; total: number; summary: { barcodes: number; categories: number; products: number } };
type Generation = { ids: number[]; created: number };
const productLimit = 50;
const batchLimit = 500;

function BarcodePreview({ value }: { value: string }) {
  const element = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = element.current;
    if (!svg) return;
    const render = (window as Window & {
      JsBarcode?: (target: SVGSVGElement, value: string, options: Record<string, string | number | boolean>) => void;
    }).JsBarcode;
    if (value && render) render(svg, value, { format: 'CODE128', width: 2, height: 48, displayValue: false, margin: 12 });
    else svg.replaceChildren();
  }, [value]);

  return <div className="barcode-preview-image" hidden={!value}><svg ref={element} aria-hidden="true" /></div>;
}

export default function MarketingBarcodes({ data }: { data: BarcodePageData }) {
  const base = data.urls.marketingBarcodes;
  const prefixes = data.barcodePrefixes;
  const categories = data.barcodeCategories;
  const nextRow = useRef(1);
  const [rows, setRows] = useState<ProductRow[]>(() => [newRow(0)]);
  const [open, setOpen] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const [sort, setSort] = useState('date-desc');
  const [availability, setAvailability] = useState<{ key: string; codes: string[]; products: string[] }>();
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const saveGuard = useRef(false);

  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [registry, setRegistry] = useState<Registry>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selected, setSelected] = useState<number[]>([]);

  function generatedCode(category: ProductCategory) {
    return prefixes[category] + String(Math.floor(Math.random() * 10000)).padStart(4, '0');
  }

  function newRow(key: number): ProductRow {
    return { key, category: 'bw', barcode_value: generatedCode('bw'), product_id: '', label: '' };
  }

  function changeRow(key: number, values: Partial<Omit<ProductRow, 'key'>>) {
    setRows(current => current.map(row => row.key === key ? { ...row, ...values } : row));
  }

  useEffect(() => {
    const controller = new AbortController();
    const url = new URL(base + '/records');
    url.search = new URLSearchParams({ q: search, category, sort, page: String(page) }).toString();
    setLoading(true);
    setLoadError('');
    fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Could not load the barcode registry.');
        return await response.json() as Registry;
      })
      .then(setRegistry)
      .catch(() => { if (!controller.signal.aborted) setLoadError('Could not load the barcode registry.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [base, search, category, sort, page, revision]);

  const preview = rows.find(row => row.key === previewKey) ?? rows[0];
  const codes = rows.map(row => row.barcode_value);
  const products = rows.map(row => row.product_id.trim().toUpperCase());
  const lookup = JSON.stringify({ codes, products: products.filter(Boolean) });
  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const result = await post<{ codes: string[]; products: string[] }>(base + '/availability', JSON.parse(lookup));
        if (active) setAvailability({ key: lookup, ...result });
      } catch {
        // Saving still validates uniqueness transactionally if the live check is unavailable.
        if (active) setAvailability(undefined);
      }
    }, 300);
    return () => { active = false; window.clearTimeout(timer); };
  }, [base, lookup, open]);

  const checked = availability?.key === lookup ? availability : undefined;
  const issues = rows.map((row, i) => {
    if (codes.indexOf(row.barcode_value) !== i || checked?.codes.includes(row.barcode_value)) return 'Barcode already used. Generate a new barcode.';
    const id = products[i];
    if (!id) return '';
    if (!/^[A-Z0-9][A-Z0-9_.-]*$/.test(id)) return 'Start with a letter or number. Use only letters, numbers, dots, hyphens and underscores.';
    if (products.indexOf(id) !== i || checked?.products.includes(id)) return 'Product ID already used. Enter a unique Product ID.';
    return '';
  });
  const incomplete = rows.some((row, i) => !products[i] || !row.label.trim() || issues[i]);

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice('Copied ' + value);
    } catch {
      setNotice('Clipboard unavailable. Select the value to copy it manually.');
    }
  }

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saveGuard.current || incomplete) return;
    saveGuard.current = true;
    setSaving(true);
    setNotice('');
    setFormError('');
    try {
      const products = rows.map(({ category, barcode_value, product_id, label }) => ({ category, barcode_value, product_id, label }));
      const result = await post<Generation>(base + '/products', { rows: products });
      const noun = result.created === 1 ? 'barcode' : 'barcodes';
      setNotice(`Generated ${result.created} ${noun}.`);
      setOpen(false);
      setSort('date-desc');
      setRows([newRow(nextRow.current++)]);
      setQuery('');
      setSearch('');
      setCategory('');
      setPage(1);
      setSelected(result.ids);
      setRevision(current => current + 1);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not generate barcodes. Please try again.');
    } finally {
      saveGuard.current = false;
      setSaving(false);
    }
  }

  function outputUrl(action: 'print' | 'download', ids?: number[]) {
    const url = new URL(base + '/' + action);
    if (ids) url.searchParams.set('ids', ids.join(','));
    else {
      if (search) url.searchParams.set('q', search);
      if (category) url.searchParams.set('category', category);
    }
    return url.href;
  }

  function sortHeading(key: 'date' | 'creator', title: string) {
    const ascending = sort === key + '-asc';
    const descending = sort === key + '-desc';
    return <th scope="col" aria-sort={ascending ? 'ascending' : descending ? 'descending' : undefined}>
      <button type="button" onClick={() => { setSort(key + (ascending ? '-desc' : '-asc')); setPage(1); }}>
        {title} <span aria-hidden="true">{ascending ? '↑' : descending ? '↓' : '↕'}</span>
      </button>
    </th>;
  }

  function selectRow(id: number) {
    setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]);
  }

  function addRow() {
    const row = newRow(nextRow.current++);
    setRows(current => [...current, row]);
    setPreviewKey(row.key);
    requestAnimationFrame(() => document.getElementById('barcode-product-' + row.key)?.focus());
  }

  return <section className="barcode-workspace">
    <Dialog open={open} onOpenChange={value => { if (!saving) { setOpen(value); setFormError(''); } }}>
      <div className="dashboard-heading">
        <div><h1>Barcode Generator</h1><p>Create, manage and print product barcodes.</p></div>
        <DialogTrigger asChild><Button><Plus />Add Barcode</Button></DialogTrigger>
      </div>
      <dl className="barcode-summary">
        <div><dt><Barcode />Barcodes Total</dt><dd>{registry?.summary.barcodes ?? '-'}</dd></div>
        <div><dt><CheckSquare />Selected</dt><dd>{selected.length}</dd></div>
        <div><dt><Tags />Categories</dt><dd>{registry?.summary.categories ?? '-'}</dd></div>
        <div><dt><Package />Products</dt><dd>{registry?.summary.products ?? '-'}</dd></div>
      </dl>
      {notice && <p className="pos-success" role="status">{notice}</p>}
      <DialogContent className="barcode-modal" showClose={!saving}>
        <div className="barcode-editor-heading">
          <DialogTitle>Add Barcode</DialogTitle>
          <DialogDescription>Enter a unique Product ID and item name for each barcode. Add up to 50 entries at once.</DialogDescription>
        </div>
        <div className="barcode-editor">
        <form onSubmit={generate} className="barcode-form">
          {formError && <p className="form-alert" role="alert">{formError}</p>}
          <fieldset disabled={saving}>
          {rows.map((row, index) => <fieldset className="barcode-product" key={row.key} onFocus={() => setPreviewKey(row.key)}>
            <legend>Entry {index + 1}</legend>
            <div className="barcode-fields">
              <label>Category<select value={row.category} onChange={event => {
                const category = event.target.value as ProductCategory;
                changeRow(row.key, { category, barcode_value: generatedCode(category) });
              }}><option value="bw">{categories.bw}</option><option value="asset">{categories.asset}</option></select></label>
              <label>Barcode<span className="barcode-code-input">
                <Input value={row.barcode_value} readOnly />
                <Button type="button" size="icon" variant="outline" aria-label={`Regenerate barcode for entry ${index + 1}`} onClick={() => changeRow(row.key, { barcode_value: generatedCode(row.category) })}><RotateCw /></Button>
              </span></label>
              <label>Product ID<Input id={'barcode-product-' + row.key} value={row.product_id} onChange={event => changeRow(row.key, { product_id: event.target.value })} placeholder="BRC-PRO-018" maxLength={100} required /></label>
              <label>Item product<Input value={row.label} onChange={event => changeRow(row.key, { label: event.target.value })} maxLength={255} required /></label>
            </div>
            {issues[index] ? <p className="barcode-issue" role="alert">{issues[index]}</p> :
              checked && products[index] && <p className="barcode-available">Product ID is available.</p>}
            {rows.length > 1 && <Button type="button" variant="ghost" size="sm" onClick={() => setRows(current => current.filter(item => item.key !== row.key))}><X />Remove entry {index + 1}</Button>}
          </fieldset>)}
          <div className="barcode-actions">
            <Button type="button" variant="outline" size="sm" disabled={rows.length >= productLimit} onClick={addRow}><Plus />Add Row</Button>
            <Button type="submit" size="sm" disabled={incomplete}>{saving ? 'Saving…' : 'Save All'}</Button>
          </div>
          </fieldset>
        </form>
      <aside className="barcode-preview">
        <h2><Barcode size={18} />Live preview</h2>
        <div className="barcode-preview-sheet">
          <strong>{preview.label || 'Item product'}</strong>
          <BarcodePreview value={preview.barcode_value} />
          <code>{preview.barcode_value}</code>
          <p>{preview.product_id.toUpperCase()}</p>
        </div>
      </aside>
        </div>
      </DialogContent>
    </Dialog>

    <section className="barcode-card barcode-registry" aria-labelledby="barcode-registry-heading">
      <div className="section-heading">
        <div><h2 id="barcode-registry-heading">Barcode registry</h2><p>{registry?.total ?? 0} records{selected.length > 0 && ` · ${selected.length} selected`}</p></div>
        <div className="barcode-actions">
          {selected.length > 0 && <><Button asChild variant="outline" size="sm"><a href={outputUrl('print', selected)} target="_blank" rel="noopener"><Printer />Print selected</a></Button><Button variant="ghost" size="sm" onClick={() => setSelected([])}>Clear selection</Button></>}
          <Button asChild variant="outline" size="sm"><a href={outputUrl('download', selected.length ? selected : undefined)}><Download />{selected.length ? 'Download selected CSV' : 'Download CSV'}</a></Button>
        </div>
      </div>
      <form className="barcode-filters" onSubmit={event => { event.preventDefault(); setSearch(query.trim()); setPage(1); setSelected([]); }}>
        <Input aria-label="Search barcodes" placeholder="Barcode, Product ID, or item" value={query} onChange={event => setQuery(event.target.value)} maxLength={120} />
        <select aria-label="Filter by category" value={category} onChange={event => { setCategory(event.target.value); setPage(1); setSelected([]); }}>
          <option value="">All categories</option>
          {Object.entries(categories).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
        <select aria-label="Sort barcodes" value={sort} onChange={event => { setSort(event.target.value); setPage(1); }}>
          <option value="date-desc">Newest First</option><option value="date-asc">Oldest First</option>
          <option value="creator-asc">Created By A to Z</option><option value="creator-desc">Created By Z to A</option>
          <option value="barcode-asc">Barcode A to Z</option><option value="barcode-desc">Barcode Z to A</option>
          <option value="product-asc">Item Product A to Z</option><option value="product-desc">Item Product Z to A</option>
        </select>
        <Button type="submit" variant="outline"  size="sm"><Search />Search</Button>
      </form>
      {loadError ? <div className="barcode-registry-message" role="alert">{loadError} <Button variant="ghost" size="sm" onClick={() => setRevision(value => value + 1)}>Try again</Button></div> : loading ? <p className="barcode-registry-message" role="status">Loading barcodes…</p> : (
        <>
          <div className="barcode-table-scroll">
            <table>
              <thead><tr><th scope="col">Select</th><th scope="col">Barcode</th><th scope="col">Product ID</th><th scope="col">Category</th><th scope="col">Item product</th>
                {sortHeading('date', 'Date')}{sortHeading('creator', 'Created By')}
              </tr></thead>
              <tbody>{registry?.data.length ? registry.data.map(row => <tr key={row.id}>
                <td><input type="checkbox" aria-label={`Select barcode ${row.barcode_value}`} checked={selected.includes(row.id)} disabled={selected.length >= batchLimit && !selected.includes(row.id)} onChange={() => selectRow(row.id)} /></td>
                <td><code>{row.barcode_value}</code><button className="barcode-copy" aria-label={'Copy barcode ' + row.barcode_value} onClick={() => copy(row.barcode_value)}><Copy size={14}/></button></td>
                <td>{row.product_id}<button className="barcode-copy" aria-label={'Copy Product ID ' + row.product_id} onClick={() => copy(row.product_id)}><Copy size={14}/></button></td>
                <td>{categories[row.category]}</td><td>{row.label || '—'}</td>
                <td>{row.created_at ? <time dateTime={row.created_at}>{barcodeDate.format(new Date(row.created_at))}</time> : '—'}</td>
                <td>{row.creator_name || '—'}</td>
              </tr>) : <tr><td colSpan={7} className="barcode-muted">No matching barcodes.</td></tr>}</tbody>
            </table>
          </div>
          {!!registry && registry.last_page > 1 && <div className="barcode-pagination">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <span>Page {page} of {registry.last_page}</span>
            <Button variant="outline" size="sm" disabled={page >= registry.last_page} onClick={() => setPage(page + 1)}>Next</Button>
          </div>}
        </>
      )}
    </section>
  </section>;
}
