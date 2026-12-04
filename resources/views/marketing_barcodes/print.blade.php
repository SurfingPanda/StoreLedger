<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Print barcodes · BW Superbakeshop</title>
    <style>
        body { margin: 24px; color: #162445; font: 15px/1.5 system-ui, sans-serif; }
        header { display: flex; align-items: center; gap: 16px; margin-bottom: 18px; }
        button { padding: 8px 14px; cursor: pointer; }
        .labels { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); gap: 12px; }
        .label { break-inside: avoid; border: 1px solid #dbe0e8; border-radius: 6px; text-align: center; padding: 12px; overflow-wrap: anywhere; }
        svg { display: block; max-width: calc(100% - 24px); height: 46px; margin: 0 auto 8px; }
        strong, small { display: block; }
        @media print {
            header { display: none; }
            body { margin: 0; color: #000; }
            .labels { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
    </style>
</head>
<body>
    <header>
        <button type="button" onclick="window.print()" @disabled($barcodes->isEmpty())>Print labels</button>
        <a href="{{ route('marketing.barcodes') }}">Barcode Generator</a>
    </header>
    <main class="labels" aria-label="Barcode labels">
        @forelse ($barcodes as $barcode)
            <article class="label">
                {!! $generator->getBarcode($barcode->barcode_value, \Picqer\Barcode\BarcodeGeneratorSVG::TYPE_CODE_128, 2, 60) !!}
                <strong>{{ $barcode->barcode_value }}</strong>
                @if ($barcode->label)
                    <small>{{ $barcode->label }}</small>
                @endif
            </article>
        @empty
            <p>No barcodes selected for printing.</p>
        @endforelse
    </main>
</body>
</html>
