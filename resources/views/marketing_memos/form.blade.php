@extends('marketing_memos.layout')

@section('content')
<section class="memo-panel">
    <div class="memo-toolbar">
        <h2>{{ $memo->exists ? 'Edit Memo' : 'New Memo' }}</h2>
        <div class="memo-actions">
            <button type="button" class="memo-btn" aria-haspopup="dialog" data-open-memo-preview>Preview</button>
            <a class="memo-btn" href="{{ route('marketing.memos') }}">Memo Registry</a>
        </div>
    </div>

    @if($errors->any())
        <ul class="memo-errors" role="alert">
            @foreach($errors->all() as $error)
                <li>{{ $error }}</li>
            @endforeach
        </ul>
    @endif

    <form method="POST" enctype="multipart/form-data" action="{{ $memo->exists ? route('marketing.memos.update', $memo) : route('marketing.memos.store') }}" data-memo-preview-url="{{ route('marketing.memos.preview', $memo->exists ? ['memo' => $memo] : []) }}">
        @csrf
        @if($memo->exists) @method('PUT') @endif
        <div class="memo-sheet">
            @include('marketing_memos.letterhead', ['logo' => asset('marketing-dr-logo.png')])

            <table class="memo-edit-header" aria-label="Memo details">
                <colgroup><col class="memo-to-column"><col class="memo-value-column"><col class="memo-doc-column"><col></colgroup>
                <tr>
                    <th scope="row"><label for="memo-recipient">To</label></th>
                    <td><input id="memo-recipient" name="recipient" value="{{ old('recipient', $memo->recipient) }}" maxlength="255" required></td>
                    <th scope="row" class="memo-document-field"><label for="memo-number">Document Number</label></th>
                    <td class="memo-document-field"><input id="memo-number" name="memo_number" value="{{ old('memo_number', $memo->memo_number) }}" placeholder="MEMO_MRCM26-09-000104" maxlength="80" pattern="[A-Za-z0-9][A-Za-z0-9_.\-]*" required></td>
                </tr>
                <tr>
                    <th scope="row"><label for="memo-sender">From</label></th>
                    <td><input id="memo-sender" name="sender" value="{{ old('sender', $memo->sender) }}" maxlength="255" required></td>
                    <th scope="row" class="memo-document-field"><label for="memo-subject">Subject</label></th>
                    <td class="memo-document-field"><input id="memo-subject" name="subject" value="{{ old('subject', $memo->subject) }}" maxlength="255" required></td>
                </tr>
                <tr>
                    <th scope="row"><label for="memo-issue-date">Date</label></th>
                    <td><input id="memo-issue-date" type="date" name="issue_date" value="{{ old('issue_date', $memo->issue_date?->format('Y-m-d')) }}" min="1900-01-01" max="2100-12-31" required></td>
                    <td></td><td></td>
                </tr>
            </table>

            <textarea class="memo-edit-body" name="body" rows="2" maxlength="12000" aria-label="Memo Body" placeholder="Write the memo here">{{ old('body', $memo->body) }}</textarea>

            @include('marketing_memos.activities')
            @include('marketing_memos.product_table')
        </div>

        <details class="memo-settings" @if($errors->hasAny(['month_code', 'page_number', 'status'])) open @endif>
            <summary>Memo settings</summary>
            <div class="memo-fields">
            <label class="memo-field">Month Code
                <select name="month_code">
                    <option value="">Use issue month</option>
                    @for($code = 1; $code <= 12; $code++)
                        <option value="{{ $code }}" @selected((int) old('month_code', $memo->month_code) === $code)>{{ \Illuminate\Support\Carbon::create(2000, $code, 1)->format('M') }}</option>
                    @endfor
                </select>
            </label>
            <label class="memo-field">Page # <small>Optional archive reference</small>
                <input type="number" name="page_number" value="{{ old('page_number', $memo->page_number) }}" min="1" max="99999">
            </label>
            <label class="memo-field">Status
                <select name="status" required>
                    @foreach(\App\Models\MarketingMemo::STATUSES as $key => $label)
                        <option value="{{ $key }}" @selected(old('status', $memo->status) === $key)>{{ $label }}</option>
                    @endforeach
                </select>
            </label>
            </div>
        </details>
        <button type="submit" class="memo-btn memo-btn-primary">Save Memo</button>
    </form>

    <dialog class="memo-preview-dialog" aria-labelledby="memo-preview-title" data-memo-preview>
        <div class="memo-toolbar">
            <h2 id="memo-preview-title">Memo Preview</h2>
            <form method="dialog"><button class="memo-btn" autofocus>Close</button></form>
        </div>
        <p role="status" data-memo-preview-status></p>
        <iframe class="memo-preview" title="Draft memo preview" sandbox="allow-same-origin" hidden></iframe>
    </dialog>
</section>
@endsection

@push('page-scripts')
<script src="{{ asset('js/marketing-memo-products.js') }}?v={{ filemtime(public_path('js/marketing-memo-products.js')) }}"></script>
@endpush
