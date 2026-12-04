@extends('marketing_memos.layout')

@section('content')
<section class="memo-panel">
    <div class="memo-toolbar">
        <div>
            <h2>{{ $memo->subject }}</h2>
            <span class="memo-hint">{{ $memo->memo_number }} · {{ $memo->issue_date->format('M j, Y') }}</span>
            <span class="memo-status {{ $memo->status }}">{{ \App\Models\MarketingMemo::STATUSES[$memo->status] }}</span>
        </div>
        <div class="memo-actions">
            <a class="memo-btn" href="{{ route('marketing.memos') }}">Memo Registry</a>
            <a class="memo-btn" href="{{ route('marketing.memos.edit', $memo) }}">Edit Memo</a>
            <a class="memo-btn" href="{{ route('marketing.memos.pdf', $memo) }}" target="_blank" rel="noopener">Open PDF</a>
            <a class="memo-btn memo-btn-primary" href="{{ route('marketing.memos.pdf', ['memo' => $memo, 'download' => 1]) }}">Download PDF</a>
        </div>
    </div>
    <iframe class="memo-preview" src="{{ route('marketing.memos.pdf', $memo) }}" title="PDF preview of {{ $memo->subject }}"></iframe>
</section>
@endsection
