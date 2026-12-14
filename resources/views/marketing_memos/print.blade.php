<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    @if($preview)
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'">
    @endif
    <title>{{ $memo->memo_number }} - {{ $memo->subject }}</title>
    <style>
        @page { margin:112pt 28pt 32pt; }
        body { font-family:DejaVu Sans,sans-serif; font-size:9pt; color:#111; margin:0; }
        .letterhead { position:fixed; top:-92pt; left:0; right:0; height:76pt; border-bottom:1pt solid #777; color:#18355d; }
        .memo-header, .activity, .products { width:100%; border-collapse:collapse; table-layout:fixed; }
        .letterhead .brand { position:absolute; left:5pt; top:0; font-size:8pt; font-weight:bold; }
        .letterhead img { width:78pt; height:auto; }
        .letterhead .office { position:absolute; right:0; top:0; text-align:right; font-weight:bold; line-height:1.35; }
        .letterhead .office strong { font-size:11pt; }
        .memo-header td, .memo-header th, .activity td, .activity th, .products td, .products th { border:1pt solid #111; padding:3pt 4pt; overflow-wrap:break-word; }
        .memo-header th { text-align:right; }
        .memo-header .field-label { width:8%; }
        .memo-header .field-value { width:37%; }
        .memo-header th.document { width:20%; }
        .memo-header td.document { width:35%; }
        .memo-header .document { color:#bb141e; font-weight:bold; }
        .memo-header td.document { text-align:center; }
        .memo-body { margin:9pt 0 11pt; line-height:1.5; white-space:pre-wrap; overflow-wrap:break-word; }
        .activity, .products { margin-top:10pt; }
        .activity > thead > tr > th, .products th { background:#21144c; color:#fff; text-align:center; }
        .activity > tbody > tr > td { vertical-align:top; padding:6pt; }
        .activity .visual-heading { width:34%; }
        .activity .details-heading { width:66%; }
        .activity .visual { text-align:center; }
        .activity img { max-width:100%; max-height:245pt; }
        .activity .details { font-size:8pt; line-height:1.25; }
        .promo-heading { color:#bb141e; font-weight:bold; }
        .promo-label { font-weight:bold; margin-top:5pt; }
        .promo-mechanics { white-space:pre-wrap; }
        .promo-mechanics { background:#132858; color:#fff; padding:3pt 4pt; }
        .promo-bullets { margin:1pt 0 3pt; padding-left:14pt; }
        .activity .products { font-size:7.5pt; margin-top:5pt; }
        .activity .products th, .activity .products td { border-width:.65pt; padding:2pt 3pt; }
        .activity .pricing th { background:#fff274; color:#171717; }
        .activity .allocation th { background:#132858; }
        .products { font-size:8.5pt; }
        .products thead { display:table-header-group; }
        .products td { vertical-align:top; }
        @if($preview)
            html { background:#f3f5f9; }
            body { box-sizing:border-box; max-width:816px; min-height:100vh; margin:0 auto; padding:clamp(12px,4vw,38px); background:#fff; }
            .letterhead { position:relative; inset:auto; margin-bottom:10pt; }
            @media(max-width:480px) {
                .letterhead { display:flex; gap:8px; align-items:start; justify-content:space-between; height:auto; padding-bottom:8pt; }
                .letterhead .brand, .letterhead .office { position:static; }
                .letterhead img { width:55pt; display:block; }
            }
        @endif
    </style>
</head>
<body>
    @include('marketing_memos.letterhead')

    <table class="memo-header">
        <tr><th scope="row" class="field-label">To</th><td class="field-value">{{ $memo->recipient }}</td><th scope="row" class="document">Document Number</th><td class="document">{{ $memo->memo_number }}</td></tr>
        <tr><th scope="row">From</th><td>{{ $memo->sender }}</td><th scope="row" class="document">Subject</th><td class="document">{{ $memo->subject }}</td></tr>
        <tr><th scope="row">Date</th><td>{{ $memo->issue_date?->format('F j, Y') }}</td><td></td><td></td></tr>
    </table>

    @if($memo->body)
        <div class="memo-body">{{ $memo->body }}</div>
    @endif

    @if($activities !== [])
        <table class="activity">
            <thead><tr>
                <th scope="col" class="visual-heading">Key Visuals</th>
                <th scope="col" class="details-heading">Details of the Activity</th>
            </tr></thead>
            <tbody>
                @foreach($activities as $activity)
                    <tr>
                        <td class="visual">
                            @if(isset($activity['local_visual']))
                                <img data-memo-local-visual="{{ $activity['local_visual'] }}" alt="Promo key visual">
                            @elseif($activity['visual'])
                                <img src="{{ $activity['visual'] }}" alt="Promo key visual">
                            @endif
                        </td>
                        <td class="details">
                            @if(!empty($activity['title'])) <div class="promo-heading">PROMO: {{ $activity['title'] }}</div> @endif
                            @if(!empty($activity['code'])) <div class="promo-heading">Promo Code: {{ $activity['code'] }}</div> @endif
                            @if(!empty($activity['period'])) <div class="promo-heading">Promo Period: {{ $activity['period'] }}</div> @endif
                            @if(!empty($activity['mechanics_bullets']) || !empty($activity['mechanics']))
                                <div class="promo-label">Promo Mechanics</div>
                                @include('marketing_memos.print_bullets', ['text' => $activity['mechanics_bullets'] ?? null])
                                @if(!empty($activity['mechanics'])) <div class="promo-mechanics">{{ $activity['mechanics'] }}</div> @endif
                            @endif
                            @include('marketing_memos.print_table', ['rows' => $activity['pricing_rows'], 'variant' => 'pricing'])
                            @include('marketing_memos.print_bullets', ['text' => $activity['notes'] ?? null, 'label' => 'Marketing Promo Allocation'])
                            @include('marketing_memos.print_table', ['rows' => $activity['allocation_rows'], 'variant' => 'allocation'])
                            @include('marketing_memos.print_bullets', ['text' => $activity['controls'] ?? null, 'label' => 'Promo Controls'])
                        </td>
                    </tr>
                @endforeach
            </tbody>
        </table>
    @endif

    @include('marketing_memos.print_table', ['rows' => $productRows])
</body>
</html>
