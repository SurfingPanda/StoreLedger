const tags = new Set('div p br hr h1 h2 h3 blockquote table colgroup col caption thead tbody tfoot tr th td ul ol li strong b em i u s span font img a sub sup'.split(' '));
const styles = new Set('color background-color font-family font-size font-weight font-style text-decoration text-align vertical-align page-break-after width height max-width line-height table-layout border-collapse border border-top border-right border-bottom border-left border-color border-top-color border-right-color border-bottom-color border-left-color padding padding-top padding-right padding-bottom padding-left margin margin-top margin-right margin-bottom margin-left'.split(' '));

export function spreadsheetText(text: string): HTMLTableElement | null {
  if (!text.includes('\t')) return null;
  const rows: string[][] = [[]];
  let value = '';
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (character === '"' && (quoted || !value)) {
      if (quoted && text[index + 1] === '"') {
        value += '"';
        index++;
      } else quoted = !quoted;
    } else if (!quoted && (character === '\t' || character === '\n' || character === '\r')) {
      rows[rows.length - 1].push(value);
      value = '';
      if (character !== '\t') {
        if (character === '\r' && text[index + 1] === '\n') index++;
        if (index + 1 < text.length) rows.push([]);
      }
    } else value += character;
  }
  if (!/[\r\n]$/.test(text) || quoted) rows[rows.length - 1].push(value);
  if (!rows.some(row => row.length > 1)) return null;
  const table = document.createElement('table');
  table.style.width = '100%';
  table.style.tableLayout = 'fixed';
  const body = table.createTBody();
  for (const [index, values] of rows.entries()) {
    const row = index === 0 && rows.length > 1 ? table.createTHead().insertRow() : body.insertRow();
    for (const field of values) {
      const cell = document.createElement(row.parentElement?.localName === 'thead' ? 'th' : 'td');
      cell.textContent = field;
      row.append(cell);
    }
  }
  return table;
}

export function cleanPastedContent(html: string, pasted = false) {
  const source = document.createElement('template');
  source.innerHTML = html;
  function copy(node: Node, parent: DocumentFragment | HTMLElement) {
    if (node.nodeType === Node.TEXT_NODE) {
      parent.append(document.createTextNode(node.textContent ?? ''));
      return;
    }
    if (!(node instanceof Element) || /^(script|style|iframe|object|embed|svg|math|link|meta)$/i.test(node.localName)) return;
    const tag = node.localName;
    if (!tags.has(tag)) {
      node.childNodes.forEach(child => copy(child, parent));
      return;
    }
    const element = document.createElement(tag);
    const sourceStyle = (node as HTMLElement).style;
    for (const property of styles) {
      const value = sourceStyle?.getPropertyValue(property);
      if (value && !/[()]/.test(value.replace(/rgba?\([\d.,% /]+\)/gi, ''))) element.style.setProperty(property, value);
    }
    if (tag === 'img') {
      if (sourceStyle.display === 'block') element.style.display = 'block';
      if (['left', 'right'].includes(sourceStyle.cssFloat)) element.style.cssFloat = sourceStyle.cssFloat;
      const src = node.getAttribute('src') ?? '';
      if (!/^data:image\/(png|jpeg);base64,[\w+/=]+$/i.test(src)) return;
      element.setAttribute('src', src);
      element.setAttribute('alt', node.getAttribute('alt') ?? 'Memo image');
    }
    if (tag === 'a') {
      const href = node.getAttribute('href') ?? '';
      if (/^(https:\/\/|mailto:|#)/i.test(href)) element.setAttribute('href', href);
    }
    for (const attr of ['colspan', 'rowspan', 'span']) {
      const value = Number(node.getAttribute(attr));
      if (value > 1 && value <= 100 && Number.isInteger(value)) element.setAttribute(attr, String(value));
    }
    if (!element.style.width && /^(table|col|td|th)$/.test(tag)) {
      const width = node.getAttribute('width') ?? '';
      if (/^\d{1,4}(?:px|%)?$/.test(width)) element.style.width = /^\d+$/.test(width) ? width + 'px' : width;
    }
    node.childNodes.forEach(child => copy(child, element));
    parent.append(element);
  }
  const fragment = document.createDocumentFragment();
  source.content.childNodes.forEach(node => copy(node, fragment));
  if (pasted) fragment.querySelectorAll('table').forEach(table => {
    const pixelWidth = (node: HTMLElement) => {
      const width = node.style.width;
      if (width.endsWith('px')) return parseFloat(width);
      if (width.endsWith('pt')) return parseFloat(width) * 4 / 3;
      return 0;
    };
    const columns = Array.from(table.querySelectorAll<HTMLElement>(':scope > colgroup > col'));
    const rows = Array.from(table.rows);
    const total = Math.max(pixelWidth(table), columns.reduce((sum, col) => sum + pixelWidth(col) * (Number(col.getAttribute('span')) || 1), 0),
      ...rows.map(row => Array.from(row.cells).reduce((sum, cell) => sum + pixelWidth(cell), 0)));
    if (total > 0) {
      for (const element of [...columns, ...rows.flatMap(row => Array.from(row.cells))]) {
        const width = pixelWidth(element);
        if (width > 0) element.style.width = `${(width / total * 100).toFixed(3)}%`;
      }
    }
    table.style.width = '100%';
    table.style.maxWidth = '100%';
    table.style.tableLayout = 'fixed';
    table.style.marginLeft = '0';
    table.style.marginRight = '0';
    const first = table.rows[0];
    if (!table.tHead && first && table.rows.length > 1 &&
        Array.from(first.cells).every(cell => cell.rowSpan === 1)) table.createTHead().append(first);
  });
  return fragment;
}

type Cell = { cell: HTMLTableCellElement; row: number; col: number; height: number; width: number };
type Action = 'row-before' | 'row-after' | 'row-delete' | 'col-before' | 'col-after' | 'col-delete' | 'merge' | 'split';

function tableGrid(table: HTMLTableElement) {
  const rows = Array.from(table.rows);
  const grid: Cell[][] = rows.map(() => []);
  const cells: Cell[] = [];
  rows.forEach((row, index) => {
    let col = 0;
    for (const cell of Array.from(row.cells)) {
      while (grid[index][col]) col++;
      const sectionEnd = rows.findIndex((next, i) => i > index && next.parentElement !== row.parentElement);
      const available = (sectionEnd < 0 ? rows.length : sectionEnd) - index;
      const entry = { cell, row: index, col, height: Math.min(cell.rowSpan || available, available), width: cell.colSpan };
      cells.push(entry);
      for (let r = index; r < index + entry.height; r++)
        for (let c = col; c < col + entry.width; c++) grid[r][c] = entry;
      col += entry.width;
    }
  });
  return { rows, grid, cells, columnCount: Math.max(0, ...grid.map(row => row.length)) };
}

export function editTable(table: HTMLTableElement, selected: HTMLTableCellElement, action: Action, range: Range | null, checkpoint: () => void) {
  const { rows, grid, cells, columnCount } = tableGrid(table);
  const current = cells.find(entry => entry.cell === selected);
  if (!current) return null;
  function add(row: HTMLTableRowElement, col: number, like = selected) {
    const next = cells.find(entry => entry.cell.parentElement === row && entry.col >= col);
    const cell = document.createElement(like.localName === 'th' ? 'th' : 'td');
    cell.style.cssText = like.style.cssText;
    cell.style.removeProperty('width');
    cell.style.removeProperty('height');
    cell.append(document.createElement('br'));
    row.insertBefore(cell, next?.cell ?? null);
    return cell;
  }
  if (action === 'merge') {
    if (!range || range.collapsed) throw new Error('Drag across the cells you want to merge first.');
    const group = cells.filter(entry => range.intersectsNode(entry.cell));
    if (group.length < 2 || group.some(entry => rows[entry.row].parentElement !== rows[group[0].row].parentElement))
      throw new Error('Select at least two cells in the same part of the table.');
    // A native text range crosses intervening cells when a selection spans rows.
    const first = group[0];
    const last = group[group.length - 1];
    const low = Math.min(first.col, last.col);
    const high = Math.max(first.col + first.width, last.col + last.width);
    const chosen = new Set<Cell | undefined>(grid.slice(first.row, last.row + last.height)
      .flatMap(row => Array.from({ length: high - low }, (_, i) => row[low + i])));
    const entries = [...chosen].filter((entry): entry is Cell => !!entry).sort((a, b) => a.row - b.row || a.col - b.col);
    const rowEnd = last.row + last.height;
    if (entries.length < 2 || chosen.has(undefined) || entries.some(entry =>
      entry.row < first.row || entry.row + entry.height > rowEnd || entry.col < low || entry.col + entry.width > high
    )) throw new Error('Choose a rectangular selection without partial merged cells.');
    checkpoint();
    const target = entries[0].cell;
    target.rowSpan = rowEnd - first.row;
    target.colSpan = high - low;
    target.style.removeProperty('width');
    for (const entry of entries.slice(1)) {
      if (entry.cell.textContent?.trim() || entry.cell.querySelector('img')) target.append(document.createElement('br'), ...Array.from(entry.cell.childNodes));
      entry.cell.remove();
    }
    return target;
  }
  if (action === 'split') {
    if (current.width === 1 && current.height === 1) throw new Error('Select a merged cell to split it.');
    checkpoint();
    selected.rowSpan = selected.colSpan = 1;
    selected.style.removeProperty('width');
    for (let r = current.row; r < current.row + current.height; r++)
      for (let c = current.col + (r === current.row ? 1 : 0); c < current.col + current.width; c++) add(rows[r], c);
    return selected;
  }
  if (action === 'row-delete' && rows.length === 1) throw new Error('Keep at least one row in the table.');
  if (action === 'col-delete' && columnCount === 1) throw new Error('Keep at least one column in the table.');
  checkpoint();
  if (action === 'row-before' || action === 'row-after') {
    const anchor = action === 'row-before' ? rows[current.row] : rows[current.row + current.height - 1];
    const index = rows.indexOf(anchor) + Number(action === 'row-after');
    const row = document.createElement('tr');
    anchor.parentNode!.insertBefore(row, action === 'row-before' ? anchor : anchor.nextSibling);
    const spanning = cells.filter(entry => entry.row < index && entry.row + entry.height > index);
    spanning.forEach(entry => { entry.cell.rowSpan = entry.height + 1; });
    for (let c = 0; c < columnCount; c++)
      if (!spanning.some(entry => c >= entry.col && c < entry.col + entry.width)) add(row, c, grid[current.row][c]?.cell);
    return row.cells[0] ?? selected;
  }
  if (action === 'row-delete') {
    const row = rows[current.row];
    const next = rows[current.row + 1];
    for (const entry of new Set(grid[current.row])) {
      if (!entry || entry.height === 1) continue;
      entry.cell.rowSpan = entry.height - 1;
      if (entry.row === current.row) {
        const successor = cells.find(candidate => candidate.row === current.row + 1 && candidate.col > entry.col);
        next.insertBefore(entry.cell, successor?.cell ?? null);
      }
    }
    row.remove();
    return (next ?? rows[current.row - 1]).cells[0] ?? null;
  }
  table.querySelectorAll(':scope > colgroup').forEach(group => group.remove());
  cells.forEach(entry => entry.cell.style.removeProperty('width'));
  if (action === 'col-delete') {
    for (const entry of new Set(grid.map(row => row[current.col]))) {
      if (!entry) continue;
      if (entry.width > 1) entry.cell.colSpan--;
      else entry.cell.remove();
    }
    return rows[current.row].cells[Math.min(current.col, rows[current.row].cells.length - 1)] ?? null;
  }
  const index = current.col + (action === 'col-after' ? current.width : 0);
  const spanning = cells.filter(entry => entry.col < index && entry.col + entry.width > index);
  spanning.forEach(entry => { entry.cell.colSpan++; });
  rows.forEach((row, r) => {
    if (!spanning.some(entry => r >= entry.row && r < entry.row + entry.height)) add(row, index, grid[r][Math.min(index, columnCount - 1)]?.cell);
  });
  return selected;
}
