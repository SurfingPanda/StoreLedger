@extends('app')

@push('page-styles')
<style>
    .memo-workspace { width:100%; padding-bottom:24px; color:#17223e; font-size:15px; line-height:1.5; }
    .memo-workspace .memo-errors { list-style:disc; }
    .memo-feedback { padding:10px 14px; border-radius:8px; background:#ecfdf3; color:#166534; }
    .memo-errors { padding:10px 14px 10px 34px; border-radius:8px; background:#fff0f0; color:#831b1b; }
    .memo-pagination { display:flex; flex-wrap:wrap; gap:12px; }

    .memo-panel { padding:clamp(16px,3vw,30px); background:#fff; border:1px solid #dce4ef; border-radius:16px; }
    .memo-toolbar { display:flex; gap:12px; flex-wrap:wrap; align-items:center; justify-content:space-between; margin-bottom:20px; }
    .memo-toolbar h2 { color:#17223e; font-size:1.35rem; margin:0; }
    .memo-actions { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
    .memo-btn { display:inline-flex; gap:7px; align-items:center; padding:9px 13px; border:1px solid #cdd7e7; border-radius:8px; background:#fff; color:#253450; font:inherit; font-weight:600; text-decoration:none; cursor:pointer; }
    .memo-btn-primary { color:#fff; background:#4031a7; border-color:#4031a7; }
    .memo-btn:hover { filter:brightness(.94); }
    .memo-filters { display:flex; align-items:end; flex-wrap:wrap; gap:12px; margin-bottom:18px; }
    .memo-field { display:flex; flex-direction:column; gap:5px; min-width:0; color:#253450; font-size:.88rem; font-weight:600; }
    .memo-field :is(input,select,textarea) { width:100%; box-sizing:border-box; padding:9px 10px; border:1px solid #cdd7e7; border-radius:8px; color:#17223e; background:#fff; font:inherit; font-weight:400; }
    .memo-field textarea { resize:vertical; }
    .memo-field small, .memo-hint { color:#526480; font-size:.8rem; font-weight:400; }
    .memo-fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; margin-bottom:20px; }
    .memo-wide { grid-column:1/-1; }
    .memo-file-remove { display:flex; gap:8px; align-items:center; color:#253450; font-size:.85rem; }
    .memo-table-scroll { overflow-x:auto; }
    .memo-registry-page { padding:clamp(12px,2vw,24px); border:1px solid #e0d9ff; border-radius:20px; background:linear-gradient(150deg,#ebe6ff,#f8f6ff 55%,#f0ecff); color:#21164f; }
    .memo-registry-header { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:14px; padding:clamp(16px,2.3vw,28px); margin-bottom:14px; border-radius:16px; background:linear-gradient(105deg,#7819bd,#4a27c0 65%,#332095); color:#fff; box-shadow:0 4px 12px #4e2b9a2b; }
    .memo-registry-header h2 { display:flex; align-items:center; gap:10px; margin:0; font-size:clamp(1.2rem,2vw,1.65rem); color:inherit; }
    .memo-registry-header-actions { display:flex; align-items:center; gap:14px; flex-wrap:wrap; font-size:.86rem; font-weight:600; }
    .memo-registry-create { color:#5324a4; border-color:#fff; }
    .memo-registry-page .memo-filters { gap:10px; padding:12px; margin-bottom:14px; border:1px solid #d9ceff; border-radius:14px; background:#fff; }
    .memo-registry-search { flex:1 1 240px; }
    .memo-search-box { position:relative; }
    .memo-registry-page .memo-field :is(input,select) { min-height:39px; border-color:#d6cbf2; }
    .memo-registry-page .memo-filters button { min-height:39px; background:#5d2dc0; border-color:#5d2dc0; color:#fff; }
    .memo-registry-table-wrap { border:1px solid #dcd2f8; border-radius:14px; background:#fff; box-shadow:0 3px 10px #4e2b9a15; }
    .memo-registry { width:100%; border-collapse:collapse; min-width:650px; }
    .memo-registry thead { background:linear-gradient(105deg,#7721bf,#4927b7 65%,#342094); color:#fff; }
    .memo-registry th, .memo-registry td { padding:11px 14px; text-align:left; font-size:.85rem; }
    .memo-registry th { font-size:.73rem; text-transform:uppercase; letter-spacing:.035em; white-space:nowrap; }
    .memo-registry td { border-bottom:1px solid #ece6f9; }
    .memo-registry tbody tr:last-child td { border-bottom:0; }
    .memo-registry tbody tr:nth-child(even) { background:#faf8ff; }
    .memo-registry tbody tr:hover { background:#f1ebff; }
    .memo-registry :is(th,td):nth-child(n+3) { text-align:center; }
    .memo-registry-number { display:inline-block; padding:4px 8px; border-radius:7px; background:#eee6ff; color:#542694; font-size:.8rem; font-weight:700; overflow-wrap:anywhere; }
    .memo-registry-subject { color:#27155c; font-weight:700; text-decoration:none; overflow-wrap:anywhere; }
    .memo-registry-subject:hover { text-decoration:underline; }
    .memo-row-actions { display:flex; align-items:center; justify-content:center; gap:6px; }
    .memo-registry .memo-registry-empty { padding:30px 14px; text-align:center; color:#61577a; }
    .memo-registry-page :is(a,button,input,select,[tabindex]):focus-visible { outline:2px solid #7846df; outline-offset:2px; }
    @media(max-width:640px) { .memo-registry-search { flex-basis:100%; } }
    .memo-status { display:inline-block; padding:3px 8px; color:#334155; background:#eef2f7; border-radius:5px; font-size:.78rem; font-weight:700; text-transform:uppercase; }
    .memo-status.published { color:#166534; background:#dcfce7; }
    .memo-pagination { margin-top:16px; }
    .memo-preview { display:block; width:100%; height:75vh; margin-top:16px; border:1px solid #dce4ef; border-radius:8px; background:#f3f5f9; }
    .memo-preview-dialog { width:min(960px,calc(100% - 24px)); max-height:calc(100% - 24px); margin:auto; padding:16px; border:1px solid #dce4ef; border-radius:12px; background:#fff; color:#17223e; }
    .memo-preview-dialog::backdrop { background:#17223e99; }
    .memo-preview-dialog .memo-toolbar { margin-bottom:12px; }
    .memo-preview-dialog .memo-preview { height:72dvh; margin-top:0; }
    .memo-preview-dialog [hidden] { display:none; }
    .memo-product-table { min-width:0; padding:12px; margin:0; border:1px solid #dce4ef; border-radius:8px; color:#253450; }
    .memo-product-table legend { padding:0 5px; font-size:.88rem; font-weight:600; }
    .memo-product-table p { margin:0 0 10px; }
    .memo-product-table table { width:100%; border-collapse:collapse; }
    .memo-product-table th, .memo-product-table td { padding:4px; border:1px solid #dce4ef; }
    .memo-product-table th { background:#f3f5f9; }
    .memo-product-table th:last-child { width:1%; }
    .memo-product-table input { width:100%; min-width:96px; box-sizing:border-box; padding:7px; border:1px solid #cdd7e7; border-radius:5px; background:#fff; color:inherit; font:inherit; }
    .memo-product-table th input { font-weight:600; }
    .memo-product-table .memo-actions { margin-top:10px; }
    .memo-product-table .memo-btn:disabled { opacity:.5; cursor:default; }
    .memo-product-table [hidden] { display:none; }
    .memo-activities h3 { margin:0; font-size:1.05rem; }
    .memo-activities > p { margin:4px 0 12px; }
    .memo-activity-card { min-width:0; margin:0 0 12px; padding:14px; border:1px solid #cdd7e7; border-radius:8px; }
    .memo-activity-card > legend { padding:0 6px; color:#253450; font-weight:700; font-size:.9rem; }
    .memo-activities [hidden] { display:none; }
    @media(max-width:640px) { .memo-fields { grid-template-columns:minmax(0,1fr); } }

    .memo-sheet { width:min(100%,816px); box-sizing:border-box; min-height:850px; padding:clamp(16px,4vw,38px); margin:0 auto 18px; background:#fff; border:1px solid #dce4ef; color:#111; font:13px/1.4 "DejaVu Sans",Arial,sans-serif; }
    .memo-sheet .letterhead { display:flex; justify-content:space-between; align-items:start; gap:16px; padding-bottom:12px; margin-bottom:14px; border-bottom:1px solid #777; color:#18355d; font-size:11px; font-weight:700; }
    .memo-sheet .letterhead img { width:104px; max-width:100%; height:auto; }
    .memo-sheet .office { text-align:right; }
    .memo-sheet .office strong { font-size:14px; }
    .memo-edit-header { width:100%; border-collapse:collapse; table-layout:fixed; }
    .memo-edit-header :is(th,td) { border:1px solid #181818; padding:3px 5px; overflow-wrap:anywhere; }
    .memo-edit-header th { text-align:right; }
    .memo-to-column { width:9%; }
    .memo-value-column { width:36%; }
    .memo-doc-column { width:20%; }
    .memo-document-field, .memo-edit-promo { color:#bb141e; font-weight:700; }
    .memo-document-field input { text-align:center; }
    .memo-sheet :is(.memo-edit-header input,.memo-edit-promo input,.memo-edit-body,.memo-edit-block textarea) { display:block; width:100%; min-width:0; box-sizing:border-box; padding:2px 3px; border:0; border-radius:0; background:transparent; color:inherit; font:inherit; }
    .memo-sheet :is(input,textarea):focus-visible { outline:2px solid #5943a4; outline-offset:-2px; }
    .memo-sheet :is(.memo-edit-body,.memo-edit-block textarea) { resize:vertical; }
    .memo-edit-body { margin:12px 0; min-height:40px; }
    .memo-sheet .memo-activity-card { border:0; padding:0; }
    .memo-activity-grid { display:grid; grid-template-columns:minmax(0,34fr) minmax(0,66fr); border-top:1px solid #181818; border-left:1px solid #181818; }
    .memo-activity-grid > div { min-width:0; border-right:1px solid #181818; border-bottom:1px solid #181818; }
    .memo-sheet-band { padding:5px 4px; background:#21144c; color:#fff; text-align:center; font-weight:700; }
    .memo-edit-visual, .memo-edit-details { padding:8px; }
    .memo-edit-visual img { display:block; width:auto; max-width:100%; max-height:220px; margin:0 auto 10px; object-fit:contain; }
    .memo-upload { display:inline-flex; position:relative; }
    .memo-upload:focus-within .memo-btn { outline:2px solid #5943a4; outline-offset:2px; }
    .memo-upload-hint { display:block; margin:4px 0 8px; overflow-wrap:anywhere; }
    .memo-edit-promo { display:grid; grid-template-columns:7rem minmax(0,1fr); align-items:baseline; gap:4px; margin-bottom:4px; font-size:12px; }
    .memo-sheet .memo-edit-promo input { background:#fff7f7; border-bottom:1px solid #f2d0d3; padding:3px 5px; }
    .memo-edit-promo input::placeholder { color:#865e62; font-weight:400; }
    .memo-edit-block { display:block; margin:7px 0; font-weight:700; font-size:12px; }
    .memo-mechanics-bullets { margin-top:8px; }
    .memo-sheet .memo-edit-block textarea { font-weight:400; }
    .memo-sheet .memo-edit-block textarea.memo-edit-mechanics { background:#132858; color:#fff; padding:4px 5px; }
    .memo-edit-mechanics::placeholder { color:#dbe4fa; }
    .memo-edit-details > details { padding-top:6px; border-top:1px solid #dce4ef; }
    .memo-sheet .memo-product-table { margin:10px 0 0; padding:0; border:0; }
    .memo-edit-details .memo-product-table { margin-top:7px; }
    .memo-sheet .memo-product-table :is(th,td) { padding:0 3px; border-color:#181818; }
    .memo-sheet .memo-product-table th { background:#21144c; color:#fff; text-align:center; }
    .memo-edit-details [data-table-variant=pricing] th { background:#fff274; color:#171717; }
    .memo-edit-details [data-table-variant=allocation] th { background:#132858; }
    .memo-sheet .memo-product-table table { table-layout:fixed; }
    .memo-sheet .memo-product-table :is(td input,th textarea) { display:block; width:100%; min-width:0; box-sizing:border-box; padding:4px; border:0; border-radius:0; background:transparent; color:inherit; font:inherit; font-size:12px; }
    .memo-sheet .memo-product-table th textarea { field-sizing:content; min-height:2rem; text-align:center; resize:none; font-weight:700; overflow-wrap:anywhere; }
    .memo-sheet .memo-product-table th textarea::placeholder { color:inherit; }
    .memo-sheet .memo-product-table th:last-child { width:28px; }
    .memo-sheet .memo-product-table td:last-child { text-align:center; }
    .memo-sheet .memo-product-table .memo-remove-row { justify-content:center; width:24px; min-height:24px; padding:0; border:0; border-radius:4px; font-size:16px; }
    .memo-sheet .memo-btn { padding:4px 7px; font-size:11px; }
    .memo-sheet [data-remove-activity], .memo-sheet [data-add-activity], .memo-edit-details > details { margin-top:6px; }
    .memo-sheet .memo-action-quiet { border-color:transparent; color:#8a2840; }
    .memo-sheet [hidden] { display:none; }
    .memo-settings { max-width:816px; margin:0 auto 16px; }
    .memo-settings summary, .memo-edit-details summary { cursor:pointer; color:#253450; font-weight:600; }
    .memo-settings .memo-fields { margin:10px 0; }
    .memo-visually-hidden { position:absolute; width:1px; height:1px; margin:-1px; clip-path:inset(50%); overflow:hidden; white-space:nowrap; }
    @media(max-width:550px) {
        .memo-sheet { padding:12px; }
        .memo-edit-header { font-size:11px; }
        .memo-edit-header :is(th,td) { padding:3px; }
        .memo-activity-grid { grid-template-columns:minmax(0,1fr); }
        .memo-activity-grid > .memo-edit-visual { grid-row:2; }
        .memo-edit-visual img { max-height:160px; }
    }

</style>
@endpush

@section('workspace-content')
<template id="marketing-memo-content">
    @if(session('success'))
        <p class="memo-feedback" role="status">{{ session('success') }}</p>
    @endif
    @yield('content')
</template>
@endsection
