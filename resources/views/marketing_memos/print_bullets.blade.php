@php
    $text = trim($text ?? '');
    if (isset($label)) {
        $text = preg_replace('/\A' . preg_quote($label, '/') . '\s*:\s*/iu', '', $text);
    }
    $items = [];
    foreach (preg_split('/\R/u', $text) as $line) {
        $item = trim(preg_replace('/^(?:[•●▪]\s*|[-*]\s+)/u', '', trim($line)));
        if ($item !== '') {
            $items[] = $item;
        }
    }
@endphp
@if($items !== [])
    @isset($label)<div class="promo-label">{{ $label }}</div>@endisset
    <ul class="promo-bullets">
        @foreach($items as $item) <li>{{ $item }}</li> @endforeach
    </ul>
@endif
