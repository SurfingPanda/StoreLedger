import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, ChevronDown, Download, FilePlus2, ImagePlus, Italic, Link2, List, ListOrdered, Maximize2, Minimize2, Printer, Redo2, Scaling, Save, Strikethrough, Table2, Underline, Undo2 } from 'lucide-react';
import { post, type AppData } from '@/lib/auth';
import { showError } from '@/lib/alerts';
import MarketingMemoRegistry, { memoUrl } from './marketing-memo-registry';
import { cleanPastedContent, editTable, spreadsheetText } from './memo-table-editing';
import '../../css/marketing-documents.css';
import { Move, Trash2, WrapText } from 'lucide-react';

type ImageAlign = 'left' | 'center' | 'right';

function imageAlignment({ style }: HTMLImageElement): ImageAlign {
  if (style.cssFloat === 'right') return 'right';
  if (style.marginLeft !== 'auto') return 'left';
  return style.marginRight === 'auto' ? 'center' : 'right';
}

function positionImage(image: HTMLImageElement, align: ImageAlign, wrap: boolean) {
  image.style.display = 'block';
  image.style.cssFloat = wrap && align !== 'center' ? align : '';
  image.style.margin = image.style.cssFloat
    ? (align === 'right' ? '0 0 6px 12px' : '0 12px 6px 0')
    : (align === 'center' ? '0 auto' : align === 'right' ? '0 0 0 auto' : '0 auto 0 0');
}

function percent(value: number, total: number) {
  return `${Math.max(0, Math.min(100, value / total * 100)).toFixed(3)}%`;
}

function memoStarter(logo: string) {
  return `<div style="font-family:Arial,sans-serif;color:#17233c;font-size:10pt;line-height:1.4"><table style="width:100%;border-collapse:collapse;border:0;margin:0 0 14px"><tbody><tr><td style="width:58%;border:0;border-bottom:2px solid #183b73;padding:0 0 9px;vertical-align:middle"><img src="${logo}" alt="BW Superbakeshop" style="width:112px;height:auto;vertical-align:middle"><span style="font-size:9pt;font-weight:bold;color:#183b73">&nbsp;&nbsp; Owned and Operated by: ELJIN Corp.</span></td><td style="width:42%;border:0;border-bottom:2px solid #183b73;padding:0 0 9px;text-align:right;color:#183b73;font-size:9pt"><strong style="font-size:12pt">ELJ COMMISSARY</strong><br>Sta. Rosa Rd., Sitio Bana Zone III-A,<br>Brgy. Maliwalo, Tarlac City 2300<br>(+6345) 982-3482</td></tr></tbody></table>
<table style="width:100%;border-collapse:collapse;margin:0 0 14px"><tbody><tr><th style="width:9%;background-color:#eef2f8;color:#17233c;text-align:right">To</th><td contenteditable="true">All Concerned Department</td><th style="width:19%;background-color:#eef2f8;color:#17233c;text-align:right">Document Number</th><td contenteditable="true">MEMO_MRCM26-11-000001</td></tr><tr><th style="background-color:#eef2f8;color:#17233c;text-align:right">From</th><td contenteditable="true">Marketing Communications Group</td><th style="background-color:#eef2f8;color:#17233c;text-align:right">Subject</th><td contenteditable="true">MONTHLY MARKETING CAMPAIGN</td></tr><tr><th style="background-color:#eef2f8;color:#17233c;text-align:right">Date</th><td contenteditable="true">${new Date().toLocaleDateString('en-PH',{year:'numeric',month:'long',day:'numeric'})}</td><td colspan="2"></td></tr></tbody></table>
<h2 style="color:#17345f">Campaign Overview</h2><p><strong>MONTH:</strong> [Campaign month and year]</p><p><strong>CAMPAIGN TITLE:</strong> [Campaign name]</p><p><strong>CAMPAIGN PERIOD:</strong> [Start date – End date]</p><p><strong>Objective:</strong> [Describe the campaign objective and customer experience.]</p><p><strong>Official Hashtags:</strong> [Add campaign hashtags]</p><p><strong>Target Chainwide Gross:</strong> [Target amount] &nbsp;&nbsp; <strong>Target Transaction Count:</strong> [Target count]</p>
<h2 style="padding:7px 9px;background-color:#183b73;color:#fff">Promo Activities</h2><table style="width:100%;border-collapse:collapse;table-layout:fixed;margin:0 0 10px"><tbody><tr><th style="width:30%;background-color:#183b73;color:#fff;text-align:center">Key Visuals</th><th style="background-color:#183b73;color:#fff;text-align:center">Details of the Activity</th></tr><tr><td style="height:125px;vertical-align:top;color:#526480">Select this area and use Insert image to add a campaign visual.</td><td><p><strong>PROMO:</strong> [Promo title]</p><p><strong>Promo Code:</strong> [Code]</p><p><strong>Promo Period:</strong> [Dates]</p><p><strong>Valid Stores:</strong> [Stores or channels]</p><p><strong>Promo Mechanics:</strong> [Explain how the promotion works and who can participate.]</p></td></tr></tbody></table>
<table style="width:100%;border-collapse:collapse;table-layout:fixed;margin:0 0 12px"><tbody><tr><th colspan="2" style="background-color:#183b73;color:#fff">PROMO PRICE</th><th colspan="2" style="background-color:#183b73;color:#fff">STORE ALLOCATION / TRANSFER COST</th></tr><tr><th style="background-color:#eef2f8">Offer</th><th style="background-color:#eef2f8">Customer Price</th><th style="background-color:#eef2f8">Corporate Stores</th><th style="background-color:#eef2f8">Franchise Stores</th></tr><tr><td>[Item or bundle]</td><td>[Price and savings]</td><td>[Allocation or cost]</td><td>[Allocation or cost]</td></tr></tbody></table><p><strong>Promo Controls:</strong> [Reporting, transaction, or store instructions]</p><h2 style="padding:7px 9px;background-color:#183b73;color:#fff">Important Reminders</h2><ul><li>[Terms and conditions]</li><li>[Accurate reporting requirements]</li><li>[Marketing material display standards]</li></ul><p style="margin-top:24px"><strong>BW Superbakeshop Marketing Group</strong></p></div>`;
}

export default function MarketingMemoEditor({ data }: { data: AppData }) {
  return data.memoRegistry ? <MarketingMemoRegistry data={data} /> : <MemoEditor data={data} />;
}

type Draft = { title: string; content: string; revision: string | null };
type StageBox = { left: number; top: number; width: number; height: number };

function MemoEditor({ data }: { data: AppData }) {
  const editor = useRef<HTMLDivElement>(null); const stage = useRef<HTMLDivElement>(null); const imageInput = useRef<HTMLInputElement>(null); const savedRange = useRef<Range | null>(null); const activeCell = useRef<HTMLTableCellElement | null>(null); const stopDrag = useRef<(() => void) | null>(null);
  const [title, setTitle] = useState(data.marketingDocument?.title ?? 'Untitled memo'); const [status, setStatus] = useState(data.marketingDocument ? 'Saved memo' : 'Draft'); const [busy, setBusy] = useState(false); const [tableRows, setTableRows] = useState('4'); const [tableColumns, setTableColumns] = useState('3');
  const formatbar = useRef<HTMLDivElement>(null);
  const [tableMenuLeft, setTableMenuLeft] = useState<number | null>(null);
  const [activeTable, setActiveTable] = useState<HTMLTableElement | null>(null); const [tableBox, setTableBox] = useState<StageBox | null>(null);
  const [activeImage, setActiveImage] = useState<HTMLImageElement | null>(null);
  const [imageBox, setImageBox] = useState<StageBox | null>(null);
  const [dropLine, setDropLine] = useState<StageBox | null>(null);
  const [toolbarTop, setToolbarTop] = useState(0);
  const [imageWidth, setImageWidth] = useState('100');
  const [selectImageHint, setSelectImageHint] = useState(false);
  const imageResizeDialog = useRef<HTMLDialogElement>(null);
  const [fullView, setFullView] = useState(false);
  const memoId = useRef(data.marketingDocument?.id ?? null);
  const revision = useRef(data.marketingDocument?.revision ?? null);
  const titleRef = useRef(title);
  const draftPrefix = `marketing-memo:${data.user?.email ?? ''}:`;
  const newDraft = useRef(new URLSearchParams(window.location.search).get('draft') ?? 'new');
  const dirty = useRef(false);
  const saving = useRef(false);
  const [isSaving, setIsSaving] = useState(false);
  const editNumber = useRef(0);
  const [edit, setEdit] = useState(0);
  const [savedEdit, setSavedEdit] = useState(0);
  const hasChanges = edit !== savedEdit;
  const [conflict, setConflict] = useState(false);
  const [saveError, setSaveError] = useState('');
  const undo = useRef<string[]>([]);
  const redo = useRef<string[]>([]);
  const lastInput = useRef(0);
  const locallyStored = useRef(false);

  useEffect(() => {
    if (!editor.current) return;
    editor.current.innerHTML = data.marketingDocument?.content ?? memoStarter(data.assets.memoLogo);
    try {
      const raw = localStorage.getItem(draftPrefix + (memoId.current ?? newDraft.current));
      if (!raw) return;
      const draft: Draft = JSON.parse(raw);
      if (typeof draft.title !== 'string' || typeof draft.content !== 'string') return;
      // Local drafts contain editor HTML. Re-sanitize before adding it to the live page.
      editor.current.replaceChildren(cleanPastedContent(draft.content));
      titleRef.current = draft.title;
      setTitle(draft.title);
      dirty.current = true;
      locallyStored.current = true;
      if (draft.revision !== revision.current) setConflict(true);
      setStatus('Recovered draft');
      setEdit(++editNumber.current);
    } catch {
      // Browser storage can be disabled.
    }
  }, []);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty.current && !locallyStored.current) { event.preventDefault(); event.returnValue = ''; }
    };
    const reconnect = () => { if (dirty.current) setEdit(++editNumber.current); };
    window.addEventListener('beforeunload', warn);
    window.addEventListener('online', reconnect);
    return () => {
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener('online', reconnect);
    };
  }, []);

  useEffect(() => {
    if (!dirty.current || conflict) return;
    const timer = window.setTimeout(() => void save(), 1400);
    return () => window.clearTimeout(timer);
  }, [edit, conflict]);

  function stashDraft() {
    if (!editor.current) return;
    try {
      localStorage.setItem(draftPrefix + (memoId.current ?? newDraft.current), JSON.stringify({
        title: titleRef.current, content: editor.current.innerHTML, revision: revision.current,
      } satisfies Draft));
      locallyStored.current = true;
    } catch {
      locallyStored.current = false;
    }
  }

  function markEdited() {
    dirty.current = true;
    stashDraft();
    setStatus(conflict ? 'Recovered draft needs attention' : 'Unsaved changes');
    setEdit(++editNumber.current);
  }

  function checkpoint() {
    const html = editor.current?.innerHTML;
    if (html === undefined || undo.current.at(-1) === html) return;
    undo.current.push(html);
    if (undo.current.length > 24) undo.current.shift();
    redo.current = [];
    lastInput.current = 0;
  }

  function restoreHistory(direction: 'undo' | 'redo') {
    const source = direction === 'undo' ? undo.current : redo.current;
    const target = direction === 'undo' ? redo.current : undo.current;
    const html = source.pop();
    if (html === undefined || !editor.current) return;
    target.push(editor.current.innerHTML);
    editor.current.innerHTML = html;
    savedRange.current = null;
    selectCell(null);
    setActiveImage(null);
    editor.current.focus();
    lastInput.current = 0;
    markEdited();
  }
  function rememberSelection() {
    const selection = window.getSelection();
    const anchor = selection?.anchorNode;
    if (!selection?.rangeCount || !anchor || !editor.current?.contains(anchor)) return;
    savedRange.current = selection.getRangeAt(0).cloneRange();
    const element = anchor instanceof Element ? anchor : anchor.parentElement;
    activeCell.current = element?.closest<HTMLTableCellElement>('td,th') ?? null;
  }
  function restoreSelection() { const selection = window.getSelection(); if (selection && savedRange.current) { selection.removeAllRanges(); selection.addRange(savedRange.current); } editor.current?.focus(); }
  function command(name: string, value?: string) { if (name === 'undo' || name === 'redo') { restoreHistory(name); return; } checkpoint(); restoreSelection(); document.execCommand('styleWithCSS', false, 'true'); document.execCommand(name, false, value); rememberSelection(); markEdited(); }
  function formatCells(property: 'backgroundColor' | 'color' | 'borderColor' | 'textAlign' | 'verticalAlign', value: string) {
    const range = savedRange.current;
    const root = editor.current;
    if (!root) return;
    const cells = range && !range.collapsed && activeTable ? Array.from(activeTable.querySelectorAll<HTMLTableCellElement>('td,th')).filter(cell => {
      return cell.closest('table') === activeTable && range.intersectsNode(cell);
    }) : [];
    if (!cells.length && activeCell.current && root.contains(activeCell.current)) cells.push(activeCell.current);
    if (!cells.length) return;
    checkpoint();
    cells.forEach(cell => { cell.style[property] = value; });
    markEdited();
  }
  const [zoomMode, setZoomMode] = useState('fit');
  const [fitZoom, setFitZoom] = useState(1);
  const zoom = zoomMode === 'fit' ? fitZoom : Number(zoomMode);
  const [cellBox, setCellBox] = useState<StageBox | null>(null);
  const [snapGuide, setSnapGuide] = useState<number | null>(null);
  const [showCellFormat, setShowCellFormat] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const previewDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const container = stage.current;
    if (!container) return;
    const observer = new ResizeObserver(() => {
      const style = getComputedStyle(container);
      const available = container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      setFitZoom(Math.max(0.1, Math.min(1, available / 1000)));
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!previewUrl) return;
    previewDialog.current?.showModal();
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  useEffect(() => () => stopDrag.current?.(), []);

  useEffect(() => {
    if (!activeImage) {
      setImageBox(null);
      return;
    }
    const refresh = () => {
      setImageBox(editor.current?.contains(activeImage) ? stageBox(activeImage) : null);
      const container = stage.current;
      if (!container) return;
      const headerBottom = container.previousElementSibling?.getBoundingClientRect().bottom ?? 0;
      setToolbarTop(Math.max(4, headerBottom - container.getBoundingClientRect().top + container.scrollTop + 5));
    };
    const observer = new ResizeObserver(refresh);
    observer.observe(activeImage);
    if (stage.current) observer.observe(stage.current);
    refresh();
    window.addEventListener('scroll', refresh, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', refresh, true);
    };
  }, [activeImage, fullView, zoom, edit]);

  function stageBox(element: HTMLElement): StageBox | null {
    const container = stage.current;
    if (!container) return null;
    const base = container.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    return {
      left: rect.left - base.left + container.scrollLeft,
      top: rect.top - base.top + container.scrollTop,
      width: rect.width,
      height: rect.height,
    };
  }

  function updateTableBox(table = activeTable, cell = activeCell.current) {
    if (!table || !editor.current?.contains(table)) {
      setTableBox(null);
      setCellBox(null);
      return;
    }
    setTableBox(stageBox(table));
    setCellBox(cell && table.contains(cell) ? stageBox(cell) : null);
  }

  function selectCell(cell: HTMLTableCellElement | null) {
    const table = cell?.closest('table') ?? null;
    if (activeCell.current !== cell) setShowCellFormat(false);
    activeCell.current = cell;
    setActiveTable(table);
    updateTableBox(table, cell);
  }

  function trackDrag(
    event: ReactPointerEvent<HTMLButtonElement>,
    cursor: string,
    apply: (dx: number, dy: number) => void,
  ) {
    if (!event.isPrimary || event.button !== 0 || stopDrag.current) return;
    event.preventDefault();
    const grip = event.currentTarget;
    const { pointerId, clientX, clientY } = event;
    grip.setPointerCapture(pointerId);
    document.body.classList.add(cursor);

    let changed = false;
    function move(next: PointerEvent) {
      if (next.pointerId !== pointerId) return;
      const dx = next.clientX - clientX;
      const dy = next.clientY - clientY;
      if (!dx && !dy) return;
      if (!changed) checkpoint();
      changed = true;
      apply(dx / zoom, dy / zoom);
      updateTableBox();
    }

    function stop(next?: PointerEvent) {
      if (next && next.pointerId !== pointerId) return;
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', stop);
      grip.removeEventListener('pointercancel', stop);
      grip.removeEventListener('lostpointercapture', stop);
      document.body.classList.remove(cursor);
      stopDrag.current = null;
      setSnapGuide(null);
      if (changed) markEdited();
    }

    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', stop);
    grip.addEventListener('pointercancel', stop);
    grip.addEventListener('lostpointercapture', stop);
    stopDrag.current = stop;
  }

  function tableSpace(table: HTMLTableElement) {
    const parent = table.parentElement!;
    const style = getComputedStyle(parent);
    const rect = parent.getBoundingClientRect();
    const left = rect.left + (parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft)) * zoom;
    const width = Math.max(1, parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
    return { left, width };
  }

  function imageAreaWidth(image: HTMLImageElement) {
    const block = image.closest<HTMLElement>('td,th,p,div,li,blockquote,h1,h2,h3,article');
    if (!block) return 0;
    const style = getComputedStyle(block);
    return Math.max(0, block.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
  }

  function setImageWidthPercent(image: HTMLImageElement, width: string) {
    image.style.width = width;
    image.style.maxWidth = '100%';
    image.style.height = 'auto';
    setImageBox(stageBox(image));
  }

  function resizeImage(image: HTMLImageElement, width: number) {
    const available = imageAreaWidth(image);
    if (available) setImageWidthPercent(image, percent(Math.max(24, width), available));
  }

  function openImageResize() {
    if (!activeImage || !editor.current?.contains(activeImage)) {
      setSelectImageHint(true);
      return;
    }
    const available = imageAreaWidth(activeImage);
    if (!available) return;
    const current = activeImage.getBoundingClientRect().width / zoom;
    setImageWidth(String(Math.max(1, Math.min(100, Math.round(current / available * 100)))));
    imageResizeDialog.current?.showModal();
  }

  function editImage(align?: ImageAlign, wrap = !!activeImage?.style.cssFloat) {
    if (!activeImage || !editor.current?.contains(activeImage)) return;
    checkpoint();
    if (align) positionImage(activeImage, align, wrap);
    else {
      activeImage.remove();
      setActiveImage(null);
      savedRange.current = null;
    }
    markEdited();
  }

  function imageDestination(x: number, y: number, image: HTMLImageElement) {
    const root = editor.current;
    const hit = document.elementFromPoint(x, y);
    if (!root || !hit || hit === image || !root.contains(hit)) return null;
    let block = hit.closest<HTMLElement>('p,h1,h2,h3,li,blockquote,td,th,div,article');
    if (!block || !root.contains(block)) return null;
    // A gap between paragraphs hits their container. Snap to the nearest content edge.
    if (block.matches('div,article,td,th,li')) {
      let distance = Infinity;
      for (const child of block.children) {
        if (!(child instanceof HTMLElement) || child === image || !child.matches('p,h1,h2,h3,blockquote,table,ul,ol,hr,img,div')) continue;
        const rect = child.getBoundingClientRect();
        const gap = Math.min(Math.abs(y - rect.top), Math.abs(y - rect.bottom));
        if (gap < distance) {
          distance = gap;
          block = child;
        }
      }
    }
    const box = stageBox(block);
    if (!box) return null;
    const after = y > block.getBoundingClientRect().top + box.height / 2;
    const inside = block.matches('td,th,li,article') || (block.matches('div') && block.contains(hit));
    const parent = inside ? block : block.parentElement!;
    const before = inside ? (after ? null : block.firstChild) : (after ? block.nextSibling : block);
    if (parent === image.parentElement && (before === image || before === image.nextSibling)) return null;
    return { parent, before, line: { ...box, top: box.top + (after ? box.height : 0), height: 3 } };
  }

  function startImageMove(event: ReactPointerEvent<HTMLElement>, image: HTMLImageElement) {
    if (!event.isPrimary || event.button !== 0 || stopDrag.current) return;
    event.preventDefault();
    const grip: HTMLElement = event.currentTarget instanceof HTMLButtonElement ? event.currentTarget : image;
    const { pointerId, clientX, clientY } = event;
    grip.setPointerCapture(pointerId);
    let moving = false;
    function move(next: PointerEvent) {
      if (next.pointerId !== pointerId) return;
      if (!moving && Math.hypot(next.clientX - clientX, next.clientY - clientY) < 5) return;
      moving = true;
      document.body.classList.add('memo-moving-image');
      setDropLine(imageDestination(next.clientX, next.clientY, image)?.line ?? null);
    }
    function stop(next?: PointerEvent) {
      if (next && next.pointerId !== pointerId) return;
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', stop);
      grip.removeEventListener('pointercancel', stop);
      grip.removeEventListener('lostpointercapture', stop);
      document.body.classList.remove('memo-moving-image');
      setDropLine(null);
      stopDrag.current = null;
      if (!moving || next?.type !== 'pointerup' || !editor.current?.contains(image)) return;
      const target = imageDestination(next.clientX, next.clientY, image);
      if (!target) return;
      checkpoint();
      target.parent.insertBefore(image, target.before);
      positionImage(image, imageAlignment(image), !!image.style.cssFloat);
      savedRange.current = null;
      markEdited();
    }
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', stop);
    grip.addEventListener('pointercancel', stop);
    grip.addEventListener('lostpointercapture', stop);
    stopDrag.current = stop;
  }

  function dragImageResize(event: ReactPointerEvent<HTMLButtonElement>, horizontal: number, vertical: number) {
    if (!activeImage) return;
    const bounds = activeImage.getBoundingClientRect();
    if (!bounds.width) return;
    const width = bounds.width / zoom;
    const ratio = bounds.height / bounds.width;
    trackDrag(event, 'memo-resizing-image', (dx, dy) => {
      resizeImage(activeImage, width + (horizontal * dx + vertical * dy * ratio) / (1 + ratio * ratio));
    });
  }

  function dragTableMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const table = activeTable;
    const container = stage.current;
    if (!table || !container) return;
    const space = tableSpace(table);
    const rect = table.getBoundingClientRect();
    const initialLeft = (rect.left - space.left) / zoom;
    const width = Math.min(space.width, rect.width / zoom);
    const initialTop = parseFloat(getComputedStyle(table).marginTop) || 0;
    const center = (space.width - width) / 2;
    const guide = space.left - container.getBoundingClientRect().left + container.scrollLeft + space.width * zoom / 2;

    trackDrag(event, 'memo-moving-table', (dx, dy) => {
      const left = Math.max(0, Math.min(space.width - width, initialLeft + dx));
      const snapped = Math.abs(left - center) * zoom <= 10;
      table.style.width = percent(width, space.width);
      table.style.marginLeft = percent(snapped ? center : left, space.width);
      table.style.marginRight = '0';
      if (dy) table.style.marginTop = `${Math.round(Math.max(0, Math.min(960, initialTop + dy)))}px`;
      setSnapGuide(snapped ? guide : null);
    });
  }

  function dragTableResize(event: ReactPointerEvent<HTMLButtonElement>) {
    const table = activeTable;
    if (!table) return;
    const space = tableSpace(table);
    const rect = table.getBoundingClientRect();
    const left = Math.max(0, (rect.left - space.left) / zoom);
    const limit = Math.max(1, space.width - left);
    const width = rect.width / zoom;
    const height = rect.height / zoom;

    trackDrag(event, 'memo-resizing-table', (dx, dy) => {
      if (dx) {
        table.style.marginLeft = percent(Math.min(left, space.width - 1), space.width);
        table.style.marginRight = '0';
        table.style.width = percent(Math.max(Math.min(160, limit), Math.min(limit, width + dx)), space.width);
        table.style.maxWidth = '100%';
      }
      if (dy) table.style.height = `${Math.round(Math.max(28, Math.min(960, height + dy)))}px`;
    });
  }

  function dragCellEdge(event: ReactPointerEvent<HTMLButtonElement>, axis: 'row' | 'column') {
    const cell = activeCell.current;
    const table = activeTable;
    if (!cell || !table) return;
    const row = cell.parentElement as HTMLTableRowElement;
    if (axis === 'row') {
      const height = row.getBoundingClientRect().height / zoom;
      trackDrag(event, 'memo-resizing-row', (_, dy) => {
        row.style.height = `${Math.round(Math.max(24, Math.min(960, height + dy)))}px`;
        table.style.removeProperty('height');
      });
      return;
    }

    const bounds = table.getBoundingClientRect();
    const edge = cell.getBoundingClientRect().right;
    if (edge >= bounds.right - 2) return;
    const rows = Array.from(table.rows, rowElement => Array.from(rowElement.cells, c => ({ cell: c, bounds: c.getBoundingClientRect() })));
    const leftCells = rows.flat().filter(item => Math.abs(item.bounds.right - edge) <= 2);
    const rightCells = rows.flat().filter(item => Math.abs(item.bounds.left - edge) <= 2);
    if (!leftCells.length || !rightCells.length) return;
    const minLeft = Math.min(...leftCells.map(item => item.bounds.width)) / zoom;
    const minRight = Math.min(...rightCells.map(item => item.bounds.width)) / zoom;
    const min = Math.min(32, minLeft, minRight);
    const width = bounds.width / zoom;

    trackDrag(event, 'memo-resizing-column', dx => {
      const change = Math.max(min - minLeft, Math.min(minRight - min, dx));
      // A merged first row cannot define all column widths in fixed layout.
      table.style.tableLayout = 'auto';
      for (const item of leftCells) item.cell.style.width = percent(item.bounds.width / zoom + change, width);
      for (const item of rightCells) item.cell.style.width = percent(item.bounds.width / zoom - change, width);
    });
  }

  useEffect(() => {
    if (!activeTable) return;
    const refresh = () => updateTableBox(activeTable);
    const observer = new ResizeObserver(refresh);
    observer.observe(activeTable);
    if (editor.current) observer.observe(editor.current);
    refresh();
    return () => observer.disconnect();
  }, [activeTable, fullView, zoom]);

  function syncPaperSelection(event: { target: EventTarget }) {
    rememberSelection();
    const image = event.target instanceof HTMLImageElement ? event.target : null;
    setActiveImage(image);
    selectCell(image ? null : activeCell.current);
  }

  function handlePaperPointer(event: ReactPointerEvent<HTMLElement>) {
    const target = event.target;
    const image = target instanceof HTMLImageElement ? target : null;
    const cell = target instanceof Element ? target.closest<HTMLTableCellElement>('td,th') : null;
    if (image) {
      setSelectImageHint(false);
      window.getSelection()?.removeAllRanges();
      startImageMove(event, image);
    }
    setActiveImage(image);
    selectCell(image ? null : cell);
  }

  function insertTable() { checkpoint(); restoreSelection(); const rows = Number(tableRows), cols = Number(tableColumns); const html = `<table style="width:100%;border-collapse:collapse;table-layout:fixed"><tbody>${Array.from({length:rows},(_,r)=>`<tr>${Array.from({length:cols},(_,c)=>r===0?`<th style="border:1px solid #183b73;background-color:#183b73;color:#fff;padding:6px">Heading ${c+1}</th>`:'<td style="border:1px solid #64748b;padding:6px">Type here</td>').join('')}</tr>`).join('')}</tbody></table><p><br></p>`; document.execCommand('insertHTML',false,html); setTableMenuLeft(null); markEdited(); rememberSelection(); }
  async function insertImage(file?: File) {
    if (!file || !file.type.startsWith('image/')) return;
    if (file.size > 8 * 1024 * 1024) {
      await showError('Choose an image smaller than 8 MB.', 'Image is too large');
      return;
    }
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      if (!context) return;
      let scale = Math.min(1, 1500 / Math.max(image.naturalWidth, image.naturalHeight));
      for (let attempt = 0; attempt < 6; attempt++) {
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const src = canvas.toDataURL('image/jpeg', Math.max(0.55, 0.82 - attempt * 0.06));
        if (src.length <= 400_000) {
          checkpoint();
          restoreSelection();
          document.execCommand('insertHTML', false, `<img src="${src}" alt="Memo image" style="max-width:65%;height:auto">`);
          rememberSelection();
          markEdited();
          return;
        }
        scale *= 0.8;
      }
      void showError('Choose a smaller image to keep it in the saved memo and PDF.');
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      void showError('This image could not be opened.');
    };
    image.src = url;
  }
  async function save(asCopy = false) {
    if (!editor.current || saving.current || !dirty.current || (conflict && !asCopy)) return;
    saving.current = true;
    setIsSaving(true);
    setSaveError('');
    setStatus('Saving…');
    const previousKey = draftPrefix + (memoId.current ?? newDraft.current);
    const submittedEdit = editNumber.current;
    try {
      const id = asCopy ? null : memoId.current;
      const result = await post<{ document_id: number; revision: string; updated_at: string }>(
        id ? `${data.urls.marketingSave}/${id}` : data.urls.marketingSave,
        { title: titleRef.current.trim() || 'Untitled memo', content: documentContent(), revision: asCopy ? null : revision.current },
      );
      if (!Number.isSafeInteger(result.document_id) || result.document_id < 1 ||
          typeof result.revision !== 'string' || !/^[0-9a-f]{64}$/.test(result.revision) ||
          !Number.isFinite(Date.parse(result.updated_at))) {
        throw new Error('The server did not confirm this save. Try again before closing the memo.');
      }
      memoId.current = result.document_id;
      revision.current = result.revision;
      setConflict(false);
      window.history.replaceState({}, '', memoUrl(data, { memo: String(result.document_id) }));
      try { localStorage.removeItem(previousKey); } catch { /* storage may be unavailable */ }
      dirty.current = submittedEdit !== editNumber.current;
      setSavedEdit(submittedEdit);
      if (dirty.current) {
        stashDraft();
        setEdit(++editNumber.current);
      }
      setStatus(dirty.current ? 'Unsaved changes' : `Saved at ${new Date(result.updated_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`);
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : 'Could not save this memo.';
      if (message.includes('changed in another tab')) setConflict(true);
      setStatus(locallyStored.current ? 'Draft kept on this device' : 'Save failed');
      setSaveError(message);
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  }
  function changeTable(action: Parameters<typeof editTable>[2]) {
    const cell = activeCell.current;
    if (!cell || !activeTable) return;
    try {
      const selected = editTable(activeTable, cell, action, savedRange.current, checkpoint);
      savedRange.current = null;
      const selection = window.getSelection();
      if (selected && selection) {
        const range = document.createRange();
        range.selectNodeContents(selected);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
        savedRange.current = range.cloneRange();
      }
      selectCell(selected);
      setShowCellFormat(false);
      markEdited();
    } catch (failure) {
      void showError(failure instanceof Error ? failure.message : 'Could not edit this table.');
    }
  }

  function documentContent() {
    const root = editor.current!;
    const copy = root.cloneNode(true) as HTMLElement;
    const copies = copy.querySelectorAll('table');
    root.querySelectorAll('table').forEach((table, index) => {
      const output = copies[index];
      const { width } = tableSpace(table);
      const first = output.rows[0];
      if (!output.tHead && output.rows.length > 1 && first &&
          Array.from(first.cells).every(cell => cell.localName === 'th' && cell.rowSpan === 1)) {
        output.createTHead().append(first);
      }
      const position = output.style.marginLeft;
      const legacyOffset = position.endsWith('px');
      if (legacyOffset || output.style.width.endsWith('px')) {
        const left = legacyOffset ? Math.max(0, Math.min(width - 1, parseFloat(position))) : 0;
        if (legacyOffset) output.style.marginLeft = percent(left, width);
        output.style.width = percent(Math.min(width - left, table.getBoundingClientRect().width / zoom), width);
        output.style.maxWidth = '100%';
      }
    });
    return copy.innerHTML;
  }

  function savePdf(url: string) {
    const link = document.createElement('a');
    link.href = url;
    link.download = `${title.replace(/[^a-z0-9_-]+/gi, '-').replace(/^-|-$/g, '') || 'memo'}.pdf`;
    link.click();
  }

  async function createPdf(preview: boolean) {
    if (!editor.current || busy) return;
    setBusy(true);
    try {
      const token = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? '';
      const response = await fetch(data.urls.marketingPdf, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/pdf', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ title: title.trim() || 'Untitled memo', content: documentContent() }),
      });
      if (!response.ok) throw new Error('Could not generate the memo PDF. Please try again.');
      const pdf = await response.blob();
      if (await pdf.slice(0, 5).text() !== '%PDF-') {
        throw new Error('The server did not return a valid PDF. Please try again.');
      }
      const url = URL.createObjectURL(pdf);
      if (preview) setPreviewUrl(url);
      else {
        savePdf(url);
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
    } catch (error) {
      await showError(error instanceof Error ? error.message : 'Could not generate the memo PDF.');
    } finally {
      setBusy(false);
    }
  }
  function toolbarButton(label:string,icon:ReactNode,action:()=>void) { return <button type="button" className="memo-tool-button" aria-label={label} title={label} onMouseDown={e=>e.preventDefault()} onClick={action}>{icon}</button>; }
  function newMemo() {
    const token = Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16)).join('-');
    window.location.assign(memoUrl(data, { fresh: '1', draft: token }));
  }
  return <section className="marketing-doc-editor" data-full-view={fullView || undefined}>
  <div className="memo-editor-header">
  <div className="memo-appbar">
    <div className="memo-document-name">
      <FilePlus2 size={19}/>
      <label><span>Document name</span><input value={title} onChange={e=>{titleRef.current=e.target.value;setTitle(e.target.value);markEdited();}} maxLength={255} aria-label="Document name"/></label>
    </div>
    <div className="memo-appbar-actions">
      <span className={`memo-save-status ${status.includes('failed')?'memo-save-error':''}`}><i/>{status}</span>
      <a className="memo-appbar-button" href={memoUrl(data, { registry: '1' })}>Memo Registry</a>
      <button type="button" className="memo-appbar-button" disabled={busy} onClick={newMemo}><FilePlus2 size={15}/>New memo</button>
      <button type="button" className="memo-appbar-button" disabled={busy} onClick={() => void createPdf(false)}><Download size={15}/>Download PDF</button>
      <button type="button" className="memo-save-button" disabled={!hasChanges || isSaving || busy || conflict} aria-busy={isSaving || undefined} onClick={() => void save()}><Save size={15}/>{isSaving ? 'Saving…' : 'Save'}</button>
    </div>
  </div>
  <div className="memo-toolbar-region">
    <div className="memo-formatbar" ref={formatbar} role="toolbar" aria-label="Document formatting"
      onScroll={() => setTableMenuLeft(null)}>
      <select className="memo-select-tool" defaultValue="p" aria-label="Paragraph style" onMouseDown={rememberSelection}
        onChange={event => command('formatBlock', event.target.value)}>
        <option value="p">Normal text</option>
        <option value="h1">Title</option>
        <option value="h2">Heading 1</option>
        <option value="h3">Heading 2</option>
        <option value="blockquote">Quote</option>
      </select>
      <select className="memo-select-tool memo-font-select" defaultValue="Arial" aria-label="Font" onMouseDown={rememberSelection}
        onChange={event => command('fontName', event.target.value)}>
        {['Arial', 'Calibri', 'Georgia', 'Times New Roman', 'Verdana'].map(font => <option key={font}>{font}</option>)}
      </select>
      <select className="memo-select-tool memo-size-select" defaultValue="3" aria-label="Font size" onMouseDown={rememberSelection}
        onChange={event => command('fontSize', event.target.value)}>
        {[8, 10, 12, 14, 18, 24, 32].map((size, index) => <option key={size} value={index + 1}>{size}</option>)}
      </select>
      <span className="memo-tool-divider"/>
      {toolbarButton('Bold', <Bold size={17}/>, () => command('bold'))}
      {toolbarButton('Italic', <Italic size={17}/>, () => command('italic'))}
      {toolbarButton('Underline', <Underline size={17}/>, () => command('underline'))}
      {toolbarButton('Strikethrough', <Strikethrough size={17}/>, () => command('strikeThrough'))}
      <span className="memo-tool-divider"/>
      {toolbarButton('Align left', <AlignLeft size={17}/>, () => command('justifyLeft'))}
      {toolbarButton('Align center', <AlignCenter size={17}/>, () => command('justifyCenter'))}
      {toolbarButton('Align right', <AlignRight size={17}/>, () => command('justifyRight'))}
      {toolbarButton('Justify', <AlignJustify size={17}/>, () => command('justifyFull'))}
      {toolbarButton('Bulleted list', <List size={17}/>, () => command('insertUnorderedList'))}
      {toolbarButton('Numbered list', <ListOrdered size={17}/>, () => command('insertOrderedList'))}
      <span className="memo-tool-divider"/>
      {toolbarButton('Undo', <Undo2 size={17}/>, () => command('undo'))}
      {toolbarButton('Redo', <Redo2 size={17}/>, () => command('redo'))}
      {toolbarButton('Insert link', <Link2 size={17}/>, () => {
        const href = window.prompt('Paste a web address or email link');
        if (href) command('createLink', href);
      })}
      <button type="button" className="memo-tool-button" title="Insert table" aria-label="Insert table"
        aria-expanded={tableMenuLeft !== null} aria-controls={tableMenuLeft !== null ? 'memo-table-menu' : undefined}
        onMouseDown={event => event.preventDefault()} onClick={event => {
          rememberSelection();
          const left = event.currentTarget.getBoundingClientRect().left - (formatbar.current?.getBoundingClientRect().left ?? 0);
          setTableMenuLeft(current => current === null ? left : null);
        }}><Table2 size={17}/><ChevronDown size={12}/></button>
      {toolbarButton('Insert image', <ImagePlus size={17}/>, () => { rememberSelection(); imageInput.current?.click(); })}
      <input ref={imageInput} type="file" accept="image/*" hidden onChange={event => {
        void insertImage(event.target.files?.[0]);
        event.currentTarget.value = '';
      }}/>
      {toolbarButton('Insert page break', <span>↵</span>, () => command('insertHTML', '<hr style="page-break-after:always"><p><br></p>'))}
      <div className="memo-format-actions">
        <select className="memo-select-tool memo-zoom-select" value={zoomMode} aria-label="Zoom" onChange={event => setZoomMode(event.target.value)}>
          <option value="fit">Fit to width</option><option value="0.5">50%</option>
          <option value="0.75">75%</option><option value="1">100%</option><option value="1.25">125%</option>
        </select>
        <button type="button" className="memo-appbar-button" disabled={busy} onClick={() => void createPdf(true)}>PDF preview</button>
        <button type="button" className="memo-appbar-button" onClick={() => window.print()}><Printer size={15}/>Print</button>
        <button type="button" className="memo-appbar-button" onClick={openImageResize}><Scaling size={15}/>Resize image</button>
        <button type="button" className="memo-appbar-button" onClick={() => setFullView(value => !value)}>
          {fullView ? <Minimize2 size={15}/> : <Maximize2 size={15}/>}
          {fullView ? 'Exit full view' : 'Full view'}
        </button>
      </div>
    </div>
    {tableMenuLeft !== null && <div id="memo-table-menu" className="memo-table-menu" style={{ left: `clamp(8px, ${tableMenuLeft}px, max(8px, 100% - 234px))` }}>
      <strong>Insert a table</strong>
      <label>Rows<select value={tableRows} onChange={event => setTableRows(event.target.value)} autoFocus>
        {Array.from({ length: 15 }, (_, index) => <option key={index + 1}>{index + 1}</option>)}
      </select></label>
      <label>Columns<select value={tableColumns} onChange={event => setTableColumns(event.target.value)}>
        {Array.from({ length: 10 }, (_, index) => <option key={index + 1}>{index + 1}</option>)}
      </select></label>
      <button type="button" onMouseDown={event => event.preventDefault()} onClick={insertTable}>Insert table</button>
    </div>}
  </div>
  {selectImageHint && <p className="memo-save-message" role="status">Select an image in the memo, then click Resize image.</p>}
  {saveError && <p className="memo-save-message" role="status">{saveError}</p>}
  {conflict && <div className="memo-save-message">This draft differs from the saved memo.
    <button type="button" className="memo-appbar-button" disabled={isSaving} onClick={() => void save(true)}>Save as a copy</button>
  </div>}
  </div>
  <div className="memo-editor-stage" ref={stage}>
    <article ref={editor} className="memo-document-page" style={{ zoom }} contentEditable
      suppressContentEditableWarning role="textbox" aria-label="Memo document editor" aria-multiline="true"
      spellCheck onBeforeInput={() => {
        const now = Date.now();
        if (now - lastInput.current > 750 || redo.current.length) checkpoint();
        lastInput.current = now;
      }} onInput={() => { setActiveImage(null); markEdited(); updateTableBox(); }}
      onKeyDown={event => {
        if ((event.key === 'Backspace' || event.key === 'Delete') && Date.now() - lastInput.current > 750) {
          checkpoint();
          lastInput.current = Date.now();
        }
        if (!(event.ctrlKey || event.metaKey) || !['z', 'y'].includes(event.key.toLowerCase())) return;
        event.preventDefault();
        restoreHistory(event.shiftKey || event.key.toLowerCase() === 'y' ? 'redo' : 'undo');
      }} onPaste={event => {
        const html = event.clipboardData.getData('text/html');
        const pasted = /<table[\s>]/i.test(html) ? cleanPastedContent(html, true)
          : spreadsheetText(event.clipboardData.getData('text/plain'));
        if (!pasted) return;
        event.preventDefault();
        checkpoint();
        const holder = document.createElement('div');
        holder.append(pasted);
        document.execCommand('insertHTML', false, holder.innerHTML);
        markEdited();
      }} onKeyUp={syncPaperSelection}
      onPointerDown={handlePaperPointer} onPointerUp={syncPaperSelection} onClick={syncPaperSelection} />
    {dropLine && <div className="memo-image-drop" style={dropLine} />}
    {activeImage && imageBox && <div className="memo-image-overlay" style={imageBox}>
      <div className="memo-image-tools" role="group" aria-label="Image controls"
        style={{ left: Math.min(0, (stage.current?.clientWidth ?? 0) - imageBox.left - 246),
          top: Math.min(imageBox.height + 10, Math.max(-49, toolbarTop - imageBox.top)) }}
        onMouseDown={event => event.preventDefault()}>
        <button type="button" title="Drag to move image" aria-label="Move image"
          onPointerDown={event => startImageMove(event, activeImage)}><Move size={17}/></button>
        {(['left', 'center', 'right'] as const).map((align, index) => {
          const Icon = [AlignLeft, AlignCenter, AlignRight][index];
          return <button key={align} type="button" title={`Align image ${align}`} aria-pressed={imageAlignment(activeImage) === align}
            onClick={() => editImage(align)}><Icon size={17}/></button>;
        })}
        <button type="button" title="Wrap text" aria-pressed={!!activeImage.style.cssFloat}
          onClick={() => editImage(imageAlignment(activeImage) === 'right' ? 'right' : 'left', !activeImage.style.cssFloat)}><WrapText size={17}/></button>
        <button type="button" title="Resize image" onClick={openImageResize}><Scaling size={17}/></button>
        <button type="button" title="Delete image" onClick={() => editImage()}><Trash2 size={17}/></button>
      </div>
      {(['nw','ne','sw','se'] as const).map(corner => <button key={corner} type="button" data-corner={corner}
        className="memo-image-resize-grip" aria-label={`Resize image ${corner}`} title="Drag or use arrow keys to resize image"
        onPointerDown={event => dragImageResize(event, corner.endsWith('w') ? -1 : 1, corner.startsWith('n') ? -1 : 1)} onKeyDown={event => {
          const direction = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : 0;
          if (!direction) return;
          event.preventDefault();
          checkpoint();
          resizeImage(activeImage, activeImage.getBoundingClientRect().width / zoom + direction * 16);
          markEdited();
        }} />)}
    </div>}
    {snapGuide !== null && tableBox && <div className="memo-center-guide"
      style={{ left: snapGuide, top: tableBox.top - 14, height: tableBox.height + 28 }} aria-hidden="true" />}
    {activeTable && tableBox && <div className="memo-table-overlay"
      style={{ left: tableBox.left, top: tableBox.top, width: tableBox.width, height: tableBox.height }}>
      <button type="button" className="memo-table-move-grip" aria-label="Move table" title="Drag to move table"
        onPointerDown={dragTableMove}>⠿</button>
      <button type="button" className="memo-table-resize-grip" aria-label="Resize table" title="Drag to resize table"
        onPointerDown={dragTableResize} />
    </div>}
    {cellBox && tableBox && <div className="memo-cell-overlay"
      style={{ left: cellBox.left, top: cellBox.top, width: cellBox.width, height: cellBox.height }}>
      {cellBox.left + cellBox.width < tableBox.left + tableBox.width - 2 &&
        <button type="button" className="memo-column-grip" aria-label="Resize column"
          title="Drag to resize column" onPointerDown={event => dragCellEdge(event, 'column')} />}
      <button type="button" className="memo-row-grip" aria-label="Resize row"
        title="Drag to resize row" onPointerDown={event => dragCellEdge(event, 'row')} />
      <button type="button" className="memo-cell-options" aria-expanded={showCellFormat}
        onMouseDown={event => event.preventDefault()} onClick={() => setShowCellFormat(open => !open)}>Cell options</button>
    </div>}
    {showCellFormat && cellBox && <div className="memo-cell-popover" style={{
      left: Math.max(8, Math.min(cellBox.left, (stage.current?.clientWidth ?? 300) + (stage.current?.scrollLeft ?? 0) - 256)),
      top: cellBox.top + cellBox.height + 28,
    }}>
      <div className="memo-table-actions" aria-label="Table actions">
        {([
          ['row-before', 'Insert row above'], ['row-after', 'Insert row below'], ['row-delete', 'Delete row'],
          ['col-before', 'Insert column left'], ['col-after', 'Insert column right'], ['col-delete', 'Delete column'],
          ['split', 'Split merged cell'],
        ] as const).map(([action, label]) => <button key={action} type="button" className="memo-appbar-button"
          onMouseDown={event => event.preventDefault()} onClick={() => changeTable(action)}>{label}</button>)}
      </div>
      <div className="memo-cell-formatbar" role="toolbar" aria-label="Table cell formatting"><button type="button" className="memo-merge-cells-button" onMouseDown={event => event.preventDefault()} onClick={() => changeTable('merge')}>Merge cells</button><label title="Cell background"><span>Fill</span><input type="color" aria-label="Cell background color" defaultValue="#ffffff" onMouseDown={rememberSelection} onChange={e=>formatCells('backgroundColor',e.target.value)}/></label><label title="Cell text color"><span>Text</span><input type="color" aria-label="Cell text color" defaultValue="#17233c" onMouseDown={rememberSelection} onChange={e=>formatCells('color',e.target.value)}/></label><label title="Cell border color"><span>Border</span><input type="color" aria-label="Cell border color" defaultValue="#64748b" onMouseDown={rememberSelection} onChange={e=>formatCells('borderColor',e.target.value)}/></label><label>Horizontal<select defaultValue="left" onMouseDown={rememberSelection} onChange={e=>formatCells('textAlign',e.target.value)}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label><label>Vertical<select defaultValue="top" onMouseDown={rememberSelection} onChange={e=>formatCells('verticalAlign',e.target.value)}><option value="top">Top</option><option value="middle">Middle</option><option value="bottom">Bottom</option></select></label><button type="button" onMouseDown={rememberSelection} onClick={()=>formatCells('backgroundColor','transparent')}>Clear fill</button></div>
    </div>}
  </div>
  <dialog ref={imageResizeDialog} className="memo-image-size-dialog" aria-labelledby="memo-image-size-title">
    <form onSubmit={event => {
      event.preventDefault();
      if (activeImage && editor.current?.contains(activeImage)) {
        checkpoint();
        setImageWidthPercent(activeImage, `${Number(imageWidth)}%`);
        markEdited();
      }
      imageResizeDialog.current?.close();
    }}>
      <h2 id="memo-image-size-title">Resize image</h2>
      <label>Width (% of available space)
        <input type="number" min="1" max="100" required value={imageWidth} onChange={event => setImageWidth(event.target.value)} autoFocus />
      </label>
      <div>
        <button type="button" className="memo-appbar-button" onClick={() => imageResizeDialog.current?.close()}>Cancel</button>
        <button type="submit" className="memo-save-button">Apply</button>
      </div>
    </form>
  </dialog>
  {previewUrl && <dialog ref={previewDialog} className="memo-preview-dialog" onClose={() => setPreviewUrl(null)} aria-label="Print preview">
    <header><strong>Print preview</strong><div>
      <a href={previewUrl} target="_blank" rel="noreferrer">Open PDF</a>
      <button type="button" className="memo-appbar-button" onClick={() => savePdf(previewUrl)}>Download PDF</button>
      <button type="button" className="memo-appbar-button" onClick={() => previewDialog.current?.close()}>Close</button>
    </div></header>
    <iframe title="Memo PDF preview" src={previewUrl} />
  </dialog>}
  </section>;
}
