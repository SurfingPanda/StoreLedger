@extends('marketing_memos.layout')

@section('content')
<section class="memo-registry-page" aria-labelledby="memo-registry-title">
    <header class="memo-registry-header">
        <h2 id="memo-registry-title">Memo Registry</h2>
        <div class="memo-registry-header-actions">
            <span>{{ number_format($memos->total()) }} {{ Str::plural('memo', $memos->total()) }}</span>
            <a class="memo-btn memo-registry-create" href="{{ route('marketing.memos.create') }}">New Memo</a>
        </div>
    </header>

    <form method="GET" action="{{ route('marketing.memos') }}" class="memo-filters">
        <label class="memo-field memo-registry-search">Search
            <input type="search" name="q" value="{{ $search }}" placeholder="Memo number or subject" maxlength="120">
        </label>
        <label class="memo-field">Month
            <select name="month">
                <option value="">All months</option>
                @for($code = 1; $code <= 12; $code++)
                    <option value="{{ $code }}" @selected($month === $code)>{{ \Illuminate\Support\Carbon::create(2000, $code, 1)->format('M') }}</option>
                @endfor
            </select>
        </label>
        <label class="memo-field">Status
            <select name="status">
                <option value="">All statuses</option>
                @foreach(\App\Models\MarketingMemo::STATUSES as $key => $label)
                    <option value="{{ $key }}" @selected($status === $key)>{{ $label }}</option>
                @endforeach
            </select>
        </label>
        <button class="memo-btn" type="submit">Filter</button>
        @if($search !== '' || $month || $status !== '')
            <a class="memo-btn" href="{{ route('marketing.memos') }}">Clear</a>
        @endif
    </form>

    <div class="memo-table-scroll memo-registry-table-wrap" role="region" aria-label="Memo results" tabindex="0">
        <table class="memo-registry">
            <thead>
                <tr>
                    <th scope="col">Memo Number</th>
                    <th scope="col">Subject</th>
                    <th scope="col">Issue Month</th>
                    <th scope="col">Page #</th>
                    <th scope="col">Status</th>
                    <th scope="col">Actions</th>
                </tr>
            </thead>
            <tbody>
                @forelse($memos as $memo)
                    <tr>
                        <td><span class="memo-registry-number">{{ $memo->memo_number }}</span></td>
                        <td><a class="memo-registry-subject" href="{{ route('marketing.memos.show', $memo) }}">{{ $memo->subject }}</a></td>
                        <td>{{ $memo->issue_date->format('M Y') }}</td>
                        <td>{{ $memo->page_number === null ? '—' : sprintf('%02d', $memo->page_number) }}</td>
                        <td><span class="memo-status {{ $memo->status }}">{{ \App\Models\MarketingMemo::STATUSES[$memo->status] }}</span></td>
                        <td>
                            <div class="memo-row-actions">
                                <a class="memo-btn" href="{{ route('marketing.memos.edit', $memo) }}">Edit</a>
                                <a class="memo-btn" href="{{ route('marketing.memos.pdf', ['memo' => $memo, 'download' => 1]) }}">Download PDF</a>
                            </div>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="6" class="memo-registry-empty">No memos found.</td></tr>
                @endforelse
            </tbody>
        </table>
    </div>
    @if($memos->hasPages())
        <nav class="memo-pagination" aria-label="Memo pages">
            @if($memos->previousPageUrl())
                <a class="memo-btn" href="{{ $memos->previousPageUrl() }}">Previous</a>
            @endif
            @if($memos->nextPageUrl())
                <a class="memo-btn" href="{{ $memos->nextPageUrl() }}">Next</a>
            @endif
        </nav>
    @endif
</section>
@endsection
