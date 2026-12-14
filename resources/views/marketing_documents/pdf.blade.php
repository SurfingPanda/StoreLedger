<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>{{ $title }}</title>
    <style>
        @page { size:letter; margin:0.55in 0.65in 0.82in; }
        body { margin:0; color:#111827; font:10.5pt/1.45 Arial,sans-serif; }
        .document { overflow-wrap:anywhere; }
        .document table { width:100%; border-collapse:collapse; table-layout:fixed; margin:8pt 0; }
        .document thead { display:table-header-group; }
        .document tfoot { display:table-footer-group; }
        .document th,.document td { border:1px solid #1f2937; padding:5pt 6pt; vertical-align:top; word-wrap:break-word; }
        .document th { background:#183b73; color:#fff; }
        .document img { max-width:100%; max-height:3in; object-fit:contain; }
        .document h1,.document h2,.document h3 { color:#17345f; line-height:1.2; }
        .document p { margin:0 0 8pt; }
        .document ul,.document ol { padding-left:22pt; }
        .document hr { border:0; border-top:1px solid #cbd5e1; margin:12pt 0; }
    </style>
</head>
<body><main class="document">{!! $content !!}</main></body>
</html>
