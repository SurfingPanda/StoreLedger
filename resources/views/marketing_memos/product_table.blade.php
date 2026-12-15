@php
    $compact = $compact ?? false;
    $tableTitle = $tableTitle ?? 'Product Table';
@endphp
<fieldset class="memo-wide memo-product-table" data-memo-product-table
          data-headings="{{ json_encode($headings ?? ['Product Name', 'Product ID', 'Quantity', 'Price']) }}"
          data-table-variant="{{ $tableVariant ?? 'products' }}"
          data-compact="{{ $compact ? '1' : '0' }}">
    <legend>{{ $tableTitle }} <span class="memo-hint">(optional)</span></legend>
    <textarea name="{{ $tableName ?? 'product_table' }}" data-products-source hidden>{{ $tableValue ?? old('product_table', $memo->product_table) }}</textarea>
    <div data-products-editor hidden>
        @unless($compact)
            <p class="memo-hint">Type one product per row. Leave the table blank if your memo has no products.</p>
        @endunless
        <div class="memo-table-scroll">
            <table aria-label="{{ $tableTitle }}">
                <thead></thead>
                <tbody></tbody>
            </table>
        </div>
        <div class="memo-actions">
            <button class="memo-btn" type="button" data-add-product><span aria-hidden="true">+</span> {{ $compact ? 'Add Row' : 'Add Product' }}</button>
        </div>
    </div>
</fieldset>
