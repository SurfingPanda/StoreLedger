import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Barcode, Download, Plus, Printer, RotateCw, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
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
type BarcodeRecord = { id: number; barcode_value: string; product_id: string; label: string | null; category: string };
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
    url.search = new URLSearchParams({ q: search, category, page: String(page) }).toString();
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
  }, [base, search, category, page, revision]);

  const preview = rows[0]?.barcode_value ?? '';

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saveGuard.current) return;
    saveGuard.current = true;
    setSaving(true);
    setNotice('');
    setFormError('');
    try {
      const products = rows.map(({ category, barcode_value, product_id, label }) => ({ category, barcode_value, product_id, label }));
      const result = await post<Generation>(base + '/products', { rows: products });
      const noun = result.created === 1 ? 'barcode' : 'barcodes';
      setNotice(`Generated ${result.created} ${noun}.`);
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

  function selectRow(id: number) {
    setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]);
  }

  function addRow() {
    const row = newRow(nextRow.current++);
    setRows(current => [...current, row]);
  }

  return <section className="barcode-workspace">
    <div className="dashboard-heading">
      <div><h1>Barcode Generator</h1><p>Generate, save, and print Code 128 barcodes.</p></div>
    </div>
    <dl className="barcode-summary">
      <div><dt>Barcodes Total</dt><dd>{registry?.summary.barcodes ?? '?'}</dd></div>
      <div><dt>Categories</dt><dd>{registry?.summary.categories ?? '?'}</dd></div>
      <div><dt>Products</dt><dd>{registry?.summary.products ?? '?'}</dd></div>
    </dl>
    {notice && <p className="pos-success" role="status">{notice}</p>}

    <div className="barcode-editor">
      <section className="barcode-card">
        <div className="barcode-editor-heading"><h2>Add barcodes</h2></div>
        <form onSubmit={generate} className="barcode-form">
          {formError && <p className="form-alert" role="alert">{formError}</p>}
          <fieldset disabled={saving}>
          {rows.map((row, index) => <fieldset className="barcode-product" key={row.key}>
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
              <label>Product ID<Input value={row.product_id} onChange={event => changeRow(row.key, { product_id: event.target.value })} placeholder="BRC-PRO-018" maxLength={100} required /></label>
              <label>Item product<Input value={row.label} onChange={event => changeRow(row.key, { label: event.target.value })} maxLength={255} required /></label>
            </div>
            {rows.length > 1 && <Button type="button" variant="ghost" size="sm" onClick={() => setRows(current => current.filter(item => item.key !== row.key))}><X />Remove entry {index + 1}</Button>}
          </fieldset>)}
          <div className="barcode-actions">
            <Button type="button" variant="outline" size="sm" disabled={rows.length >= productLimit} onClick={addRow}><Plus />Add row</Button>
            <Button type="submit" size="sm">{saving ? 'Saving…' : 'Save barcodes'}</Button>
          </div>
          </fieldset>
        </form>
      </section>

      <aside className="barcode-card barcode-preview">
        <h2><Barcode size={18} />Live preview</h2>
        <div className="barcode-preview-sheet">
          <BarcodePreview value={preview} />
          <code>{preview}</code>
        </div>
      </aside>
    </div>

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
        <Button type="submit" variant="outline" size="sm"><Search />Search</Button>
      </form>
      {loadError ? <div className="barcode-registry-message" role="alert">{loadError} <Button variant="ghost" size="sm" onClick={() => setRevision(value => value + 1)}>Try again</Button></div> : loading ? <p className="barcode-registry-message" role="status">Loading barcodes…</p> : (
        <>
          <div className="barcode-table-scroll">
            <table>
              <thead><tr><th scope="col">Select</th><th scope="col">Barcode</th><th scope="col">Product ID</th><th scope="col">Item product</th><th scope="col">Category</th></tr></thead>
              <tbody>{registry?.data.length ? registry.data.map(row => <tr key={row.id}>
                <td><input type="checkbox" aria-label={`Select barcode ${row.barcode_value}`} checked={selected.includes(row.id)} disabled={selected.length >= batchLimit && !selected.includes(row.id)} onChange={() => selectRow(row.id)} /></td>
                <td><code>{row.barcode_value}</code></td><td>{row.product_id}</td><td>{row.label || '—'}</td><td>{categories[row.category]}</td>
              </tr>) : <tr><td colSpan={5} className="barcode-muted">No matching barcodes.</td></tr>}</tbody>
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
