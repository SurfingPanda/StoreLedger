const initializeMemoTable = (section) => {
    const source = section.querySelector('[data-products-source]');
    const head = section.querySelector('thead');
    const body = section.querySelector('tbody');
    const addProduct = section.querySelector('[data-add-product]');
    const defaults = JSON.parse(section.dataset.headings);
    const compact = section.dataset.compact === '1';
    const maxRows = compact ? 5 : 60;
    const maxCellLength = compact ? 55 : 240;

    function readRows(text) {
        return text.split(/\r\n?|\n/).filter(line => line.trim()).map(line => line.split('\t'));
    }

    const saved = readRows(source.value);
    const headings = saved[0]?.length >= 2 ? saved.shift() : defaults;
    const products = saved;

    function input(value, label, placeholder, onInput, isHeading = false) {
        const field = document.createElement(isHeading ? 'textarea' : 'input');
        if (isHeading) field.rows = 2;
        else field.type = 'text';
        field.value = value ?? '';
        field.placeholder = placeholder;
        field.maxLength = maxCellLength;
        field.autocomplete = 'off';
        field.setAttribute('aria-label', label);
        field.addEventListener('input', () => {
            if (isHeading && /[\r\n\t]/.test(field.value)) {
                field.value = field.value.replace(/[\r\n\t]+/g, ' ');
            }
            onInput(field.value);
            sync();
        });
        return field;
    }

    function sync() {
        const lines = products
            .map(row => headings.map((_, index) => (row[index] ?? '').trim()))
            .filter(row => row.some(Boolean));
        const labels = headings.map((heading, index) => heading.trim() || `Column ${index + 1}`);
        const value = lines.length ? [labels, ...lines].map(row => row.join('\t')).join('\n') : '';
        if (value !== source.value) {
            source.value = value;
            source.dispatchEvent(new Event('input', { bubbles: true }));
        }
    }

    function render() {
        head.replaceChildren();
        body.replaceChildren();
        const headingRow = head.insertRow();
        headings.forEach((heading, index) => {
            const cell = document.createElement('th');
            cell.scope = 'col';
            const label = `Column ${index + 1}`;
            const field = input(heading, `${label} heading`, label, value => {
                headings[index] = value;
                Array.from(body.rows).forEach((row, rowIndex) => {
                    row.cells[index].firstElementChild.setAttribute('aria-label', `Row ${rowIndex + 1}, ${value.trim() || label}`);
                });
            }, true);
            field.addEventListener('keydown', event => {
                if (event.key === 'Enter' && !event.isComposing) {
                    event.preventDefault();
                    body.rows[0].cells[index].firstElementChild.focus();
                }
            });
            cell.append(field);
            headingRow.append(cell);
        });
        const actions = document.createElement('th');
        actions.scope = 'col';
        actions.setAttribute('aria-label', 'Row actions');
        headingRow.append(actions);

        products.forEach((product, index) => {
            const row = body.insertRow();
            headings.forEach((heading, column) => {
                const label = heading.trim() || `Column ${column + 1}`;
                row.insertCell().append(input(product[column], `Row ${index + 1}, ${label}`, '', value => {
                    product[column] = value;
                }));
            });
            const remove = document.createElement('button');
            remove.className = 'memo-btn memo-remove-row';
            remove.type = 'button';
            remove.textContent = '×';
            remove.setAttribute('aria-label', `Remove row ${index + 1}`);
            remove.title = 'Remove row';
            remove.addEventListener('click', () => {
                products.splice(index, 1);
                if (!products.length) products.push([]);
                render();
                body.rows[Math.min(index, products.length - 1)].querySelector('input').focus();
            });
            row.insertCell().append(remove);
        });

        addProduct.disabled = products.length >= maxRows;
        head.closest('table').style.minWidth = `${headings.length * 72 + 34}px`;
        sync();
    }

    addProduct.addEventListener('click', () => {
        products.push([]);
        render();
        body.lastElementChild.querySelector('input').focus();
    });

    if (!products.length) products.push([]);
    render();
    section.querySelector('[data-products-editor]').hidden = false;
};

function initializeMemoPreview(target) {
    const form = target.querySelector('[data-memo-preview-url]');
    if (!form) return;

    const dialog = target.querySelector('[data-memo-preview]');
    const status = dialog.querySelector('[data-memo-preview-status]');
    const frame = dialog.querySelector('iframe');
    let request;
    const imageUrls = [];

    dialog.addEventListener('close', () => {
        request?.abort();
        frame.removeAttribute('srcdoc');
        frame.hidden = true;
        imageUrls.forEach(url => URL.revokeObjectURL(url));
        imageUrls.length = 0;
    });

    target.querySelector('[data-open-memo-preview]').addEventListener('click', async () => {
        status.hidden = false;
        status.textContent = 'Preparing preview…';
        dialog.showModal();

        const data = new FormData(form);
        data.delete('_method');
        const localVisuals = new Map();
        for (const [name, file] of [...data]) {
            const visual = /^activities\[(\d+)\]\[visual\]$/.exec(name);
            if (!visual) continue;
            data.delete(name);
            if (file.size && ['image/jpeg', 'image/png'].includes(file.type)) {
                data.set(name, 'local');
                localVisuals.set(visual[1], file);
            }
        }
        const controller = new AbortController();
        request = controller;

        try {
            const response = await fetch(form.dataset.memoPreviewUrl, {
                method: 'POST',
                headers: { Accept: 'application/json' },
                body: data,
                signal: controller.signal,
                redirect: 'error',
            });
            if (response.status === 422) {
                const { message } = await response.json();
                throw new Error(message);
            }
            if (!response.ok || !response.headers.get('Content-Type')?.includes('text/html')) {
                throw new Error('The preview could not be generated. Please try again.');
            }

            const html = await response.text();
            if (controller.signal.aborted) return;
            const preview = new DOMParser().parseFromString(html, 'text/html');
            preview.querySelectorAll('[data-memo-local-visual]').forEach(image => {
                const file = localVisuals.get(image.dataset.memoLocalVisual);
                if (!file) return;
                const url = URL.createObjectURL(file);
                imageUrls.push(url);
                image.src = url;
            });
            frame.srcdoc = '<!doctype html>' + preview.documentElement.outerHTML;
            frame.hidden = false;
            status.hidden = true;
        } catch (error) {
            if (!controller.signal.aborted) {
                status.textContent = error.message || 'The preview could not be generated. Please try again.';
            }
        }
    });
}

document.addEventListener('marketing-memo-mounted', ({ target }) => {
    if (!(target instanceof HTMLElement)) return;
    initializeMemoPreview(target);
    target.querySelectorAll('[data-memo-product-table]').forEach(initializeMemoTable);
    const section = target.querySelector('[data-activities]');
    if (!section) return;

    const list = section.querySelector('[data-activity-list]');
    const template = section.querySelector('[data-activity-template]');
    const add = section.querySelector('[data-add-activity]');
    let nextIndex = list.children.length;

    function updateLabels() {
        Array.from(list.children).forEach((card, index) => {
            card.querySelector('[data-activity-number]').textContent = `Promo Activity ${index + 1}`;
        });
        add.disabled = list.children.length >= 8;
    }

    function initializeActivity(card) {
        const fileInput = card.querySelector('[data-memo-visual-input]');
        const preview = card.querySelector('[data-memo-visual-preview]');
        const removeVisual = card.querySelector('[data-memo-visual-remove]');
        const visualLabel = card.querySelector('[data-memo-visual-label]');
        const filename = card.querySelector('[data-memo-visual-filename]');
        const savedVisual = preview.getAttribute('src');
        let selectedVisual;

        function clearSelectedVisual() {
            if (selectedVisual) URL.revokeObjectURL(selectedVisual);
            selectedVisual = null;
        }

        function updateVisual() {
            const source = selectedVisual || (!removeVisual?.checked && savedVisual);
            if (source) preview.src = source;
            else preview.removeAttribute('src');
            preview.hidden = !source;
            visualLabel.textContent = source ? 'Change Image' : 'Add Image';
            filename.textContent = fileInput.files[0]?.name || 'JPG or PNG, up to 4 MB';
        }

        fileInput.addEventListener('change', () => {
            clearSelectedVisual();
            const file = fileInput.files[0];
            if (file && ['image/jpeg', 'image/png'].includes(file.type)) selectedVisual = URL.createObjectURL(file);
            updateVisual();
        });
        removeVisual?.addEventListener('change', updateVisual);
        updateVisual();

        const remove = card.querySelector('[data-remove-activity]');
        remove.hidden = false;
        remove.addEventListener('click', () => {
            clearSelectedVisual();
            card.remove();
            updateLabels();
            section.querySelector('[name="activities_present"]').dispatchEvent(new Event('input', { bubbles: true }));
            add.focus();
        });
    }

    Array.from(list.children).forEach(initializeActivity);
    add.hidden = false;
    add.addEventListener('click', () => {
        const card = template.content.firstElementChild.cloneNode(true);
        card.querySelectorAll('[name]').forEach(field => { field.name = field.name.replace('__INDEX__', nextIndex); });
        nextIndex += 1;
        list.append(card);
        card.querySelectorAll('[data-memo-product-table]').forEach(initializeMemoTable);
        initializeActivity(card);
        updateLabels();
        card.querySelector('input[type="text"], input:not([type])').focus();
    });

    updateLabels();
});
