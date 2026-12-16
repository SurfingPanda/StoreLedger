<?php

namespace App\Http\Controllers;

use App\Models\MarketingActivity;
use App\Models\MarketingDocument;
use Dompdf\Dompdf;
use Dompdf\Options;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use DOMDocument;
use DOMElement;
use DOMNode;

class MarketingDocumentController extends Controller
{
    private const TAGS = ['div', 'p', 'br', 'hr', 'h1', 'h2', 'h3', 'blockquote', 'table', 'colgroup', 'col', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'ul', 'ol', 'li', 'strong', 'b', 'em', 'i', 'u', 's', 'span', 'font', 'img', 'a', 'sub', 'sup'];
    private const FONTS = ['Arial', 'Calibri', 'Georgia', 'Times New Roman', 'Verdana', 'Tahoma', 'serif', 'sans-serif'];

    public function dashboard(Request $request, AuthController $auth)
    {
        $owned = MarketingDocument::where('user_id', $request->user()->id);
        $month = now()->startOfMonth();

        return $auth->page($request, 'marketing-workspace', [
            'marketingDashboard' => [
                'savedCount' => (clone $owned)->count(),
                'updatedThisMonth' => (clone $owned)->where('updated_at', '>=', $month)
                    ->where('updated_at', '<', $month->copy()->addMonth())->count(),
                'activityWeeks' => $this->activityWeeks(),
                'recentMemos' => $owned->latest('updated_at')->orderByDesc('id')
                    ->limit(5)->get(['id', 'title', 'updated_at']),
            ],
        ]);
    }

    private function activityWeeks(): array
    {
        $start = now('Asia/Manila')->startOfWeek(Carbon::MONDAY);
        $weekCount = 6;
        $weeks = [];
        for ($offset = 0; $offset < $weekCount; $offset++) {
            $week = $start->copy()->addWeeks($offset);
            $weeks[$week->toDateString()] = [
                'start' => $week->toDateString(),
                'end' => $week->addDays(6)->toDateString(),
                'calendarDay' => null,
                'counts' => array_fill_keys(MarketingActivity::TYPES, 0),
            ];
        }

        $dailyCounts = MarketingActivity::query()
            ->whereBetween('activity_date', [$start->toDateString(), $start->copy()->addWeeks($weekCount)->subDay()->toDateString()])
            ->select('activity_date', 'activity_type')->selectRaw('COUNT(*) as total')
            ->groupBy('activity_date', 'activity_type')->orderBy('activity_date')->get();

        foreach ($dailyCounts as $day) {
            $weekStart = Carbon::parse($day->activity_date, 'Asia/Manila')->startOfWeek(Carbon::MONDAY)->toDateString();
            $type = in_array($day->activity_type, MarketingActivity::TYPES, true) ? $day->activity_type : 'Other';
            $weeks[$weekStart]['counts'][$type] += (int) $day->total;
            $weeks[$weekStart]['calendarDay'] ??= $day->activity_date;
        }

        return array_values($weeks);
    }

    public function create(Request $request, AuthController $auth)
    {
        $owned = MarketingDocument::where('user_id', $request->user()->id);
        if ($request->boolean('registry')) {
            $search = trim($request->string('q')->limit(120)->toString());
            $sort = $request->query('sort');
            $sort = in_array($sort, ['oldest', 'title'], true) ? $sort : 'updated';
            $status = $request->query('status');
            $status = is_string($status) && array_key_exists($status, MarketingDocument::STATUSES) ? $status : '';
            $perPage = $request->integer('per_page', 25);
            $perPage = in_array($perPage, [10, 25, 50], true) ? $perPage : 25;
            $memos = $owned->when($search !== '', fn ($query) => $query->where('title', 'like', '%'.$search.'%'))
                ->when($status !== '', fn ($query) => $query->where('status', $status));
            $memos = match ($sort) {
                'oldest' => $memos->orderBy('updated_at')->orderBy('id'),
                'title' => $memos->orderBy('title')->orderBy('id'),
                default => $memos->latest('updated_at')->orderByDesc('id'),
            };

            return $auth->page($request, 'marketing-document-create', [
                'memoRegistry' => $memos->paginate($perPage, ['id', 'title', 'updated_at', 'status', 'tags'])->withQueryString(),
                'memoSearch' => $search,
                'memoSort' => $sort,
                'memoStatusFilter' => $status,
                'memoStatuses' => MarketingDocument::STATUSES,
            ]);
        }
        $id = $request->integer('memo');
        $document = $id ? $owned->findOrFail($id) : ($request->boolean('fresh') ? null : $owned->latest('updated_at')->first());
        return $auth->page($request, 'marketing-document-create', [
            'marketingDocument' => $document ? $document->only('id', 'title', 'content', 'updated_at') + ['revision' => $this->revision($document)] : null,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate(['title' => ['required', 'string', 'max:255'], 'content' => ['required', 'string', 'max:3000000']]);
        $document = MarketingDocument::create([
            'user_id' => $request->user()->id,
            'title' => trim($data['title']) ?: 'Untitled memo',
            'content' => $this->sanitize($data['content']),
        ]);

        return response()->json($this->saveResult($document), 201);
    }

    public function update(Request $request, MarketingDocument $document): JsonResponse
    {
        abort_unless($document->user_id === $request->user()->id, 404);
        $data = $request->validate(['title' => ['required', 'string', 'max:255'], 'content' => ['required', 'string', 'max:3000000'], 'revision' => ['nullable', 'string', 'size:64']]);
        $content = $this->sanitize($data['content']);
        return $document->getConnection()->transaction(function () use ($document, $data, $content) {
            $current = MarketingDocument::lockForUpdate()->findOrFail($document->id);
            abort_if(isset($data['revision']) && !hash_equals($this->revision($current), $data['revision']), 409, 'This memo changed in another tab. Your draft is still on this device.');
            $current->update(['title' => trim($data['title']) ?: 'Untitled memo', 'content' => $content]);
            return response()->json($this->saveResult($current));
        });
    }

    public function rename(Request $request, MarketingDocument $document): JsonResponse
    {
        abort_unless($document->user_id === $request->user()->id, 404);
        $data = $request->validate(['title' => ['required', 'string', 'max:255']]);
        $document->update(['title' => trim($data['title']) ?: 'Untitled memo']);
        return response()->json($this->saveResult($document));
    }

    public function duplicate(Request $request, MarketingDocument $document): JsonResponse
    {
        abort_unless($document->user_id === $request->user()->id, 404);
        $copy = $document->replicate();
        $copy->title = mb_substr($document->title, 0, 247).' (copy)';
        $copy->status = 'draft';
        $copy->save();
        return response()->json($this->saveResult($copy), 201);
    }

    public function publish(Request $request, MarketingDocument $document): JsonResponse
    {
        abort_unless($document->user_id === $request->user()->id, 404);
        $document->update(['status' => 'published']);

        return response()->json($this->saveResult($document));
    }

    public function updateDetails(Request $request, MarketingDocument $document): JsonResponse
    {
        abort_unless($document->user_id === $request->user()->id, 404);
        $data = $request->validate([
            'status' => ['sometimes', 'required', 'string', Rule::in(array_keys(MarketingDocument::STATUSES))],
            'tags' => ['present', 'array', 'max:10'],
            'tags.*' => ['required', 'string', 'max:32', 'not_regex:/,/'],
        ]);
        $data['tags'] = collect($data['tags'])->unique(fn (string $tag) => Str::lower($tag))->values()->all();
        $document->update($data);

        return response()->json($this->saveResult($document));
    }

    private function revision(MarketingDocument $document): string
    {
        return hash('sha256', $document->title."\0".$document->content);
    }

    private function saveResult(MarketingDocument $document): array
    {
        return ['document_id' => $document->id, 'updated_at' => $document->updated_at->toIso8601String(), 'revision' => $this->revision($document)];
    }

    public function pdf(Request $request)
    {
        $data = $request->validate(['title' => ['required', 'string', 'max:255'], 'content' => ['required', 'string', 'max:3000000']]);
        $title = trim($data['title']) ?: 'Untitled memo';
        $content = $this->sanitize($data['content']);
        $pdf = new Dompdf(new Options(['isRemoteEnabled' => false, 'isHtml5ParserEnabled' => true]));
        $pdf->loadHtml(view('marketing_documents.pdf', compact('title', 'content'))->render(), 'UTF-8');
        $pdf->setPaper('letter');
        $pdf->render();
        $canvas = $pdf->getCanvas();
        $font = $pdf->getFontMetrics()->getFont('Arial', 'normal');
        $footerColor = [0.35, 0.41, 0.53];
        $canvas->line(47, 742, 565, 742, [0.78, 0.82, 0.88], 0.6);
        $canvas->page_text(47, 755, 'BW Superbakeshop  |  Marketing Communications Group', $font, 7, $footerColor);
        $canvas->page_text(490, 755, 'Page {PAGE_NUM} of {PAGE_COUNT}', $font, 7, $footerColor);

        return response($pdf->output(), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.Str::slug($title ?: 'memo').'.pdf"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function sanitize(string $html): string
    {
        $document = new DOMDocument('1.0', 'UTF-8');
        $previous = libxml_use_internal_errors(true);
        $document->loadHTML('<!doctype html><html><head><meta charset="utf-8"></head><body><div id="memo-root">'.$html.'</div></body></html>', LIBXML_HTML_NODEFDTD | LIBXML_HTML_NOIMPLIED | LIBXML_NONET);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);
        $root = $document->getElementById('memo-root');
        if (!$root) throw ValidationException::withMessages(['content' => 'The memo content could not be read. Please try again.']);
        $safe = '';
        foreach (iterator_to_array($root->childNodes) as $child) $safe .= $this->cleanNode($child);
        return $safe;
    }

    private function cleanNode(DOMNode $node): string
    {
        if ($node->nodeType === XML_TEXT_NODE) return htmlspecialchars($node->nodeValue ?? '', ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        if (!$node instanceof DOMElement) return '';
        $tag = strtolower($node->tagName);
        if (in_array($tag, ['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math'], true)) return '';
        $children = '';
        foreach (iterator_to_array($node->childNodes) as $child) $children .= $this->cleanNode($child);
        if (!in_array($tag, self::TAGS, true)) return $children;

        $attributes = '';
        if ($tag === 'img') {
            $src = $node->getAttribute('src');
            if (!preg_match('/\Adata:image\/(png|jpeg);base64,([A-Za-z0-9+\/=]+)\z/i', $src, $match)) return '';
            $bytes = base64_decode($match[2], true);
            $info = $bytes !== false && strlen($bytes) <= 300000 ? @getimagesizefromstring($bytes) : false;
            $mime = strtolower($match[1]) === 'png' ? 'image/png' : 'image/jpeg';
            if (!$info || $info['mime'] !== $mime || $info[0] > 1800 || $info[1] > 1800) return '';
            $attributes .= ' src="'.$src.'" alt="'.htmlspecialchars(Str::limit($node->getAttribute('alt') ?: 'Memo image', 120, ''), ENT_QUOTES, 'UTF-8').'"';
        }
        if ($tag === 'a') {
            $href = trim($node->getAttribute('href'));
            if (preg_match('/\A(?:https:\/\/|mailto:|#)/i', $href)) $attributes .= ' href="'.htmlspecialchars($href, ENT_QUOTES, 'UTF-8').'" rel="noopener noreferrer"';
        }
        if (in_array($tag, ['td', 'th'], true)) {
            foreach (['colspan', 'rowspan'] as $attribute) {
                $value = $node->getAttribute($attribute);
                if (ctype_digit($value) && (int) $value >= 1 && (int) $value <= 100) $attributes .= ' '.$attribute.'="'.$value.'"';
            }
        }
        if (in_array($tag, ['col', 'colgroup'], true)) {
            $span = $node->getAttribute('span');
            if (ctype_digit($span) && (int) $span >= 1 && (int) $span <= 100) $attributes .= ' span="'.$span.'"';
        }
        $rawStyle = $node->getAttribute('style');
        if ($tag === 'font') {
            $face = $node->getAttribute('face');
            if (in_array($face, self::FONTS, true)) $rawStyle .= ';font-family:'.$face;
            $fontSizes = ['1' => '8pt', '2' => '10pt', '3' => '12pt', '4' => '14pt', '5' => '18pt', '6' => '24pt', '7' => '32pt'];
            if (isset($fontSizes[$node->getAttribute('size')])) $rawStyle .= ';font-size:'.$fontSizes[$node->getAttribute('size')];
            if ($node->hasAttribute('color')) $rawStyle .= ';color:'.$node->getAttribute('color');
        }
        $style = $this->cleanStyle($rawStyle, $tag);
        if ($tag === 'font') return $style === '' ? $children : '<span style="'.htmlspecialchars($style, ENT_QUOTES, 'UTF-8').'">'.$children.'</span>';
        if ($style !== '') $attributes .= ' style="'.htmlspecialchars($style, ENT_QUOTES, 'UTF-8').'"';
        if (in_array($tag, ['img', 'br', 'hr', 'col'], true)) return '<'.$tag.$attributes.'>';
        return '<'.$tag.$attributes.'>'.$children.'</'.$tag.'>';
    }

    private function cleanStyle(string $style, string $tag): string
    {
        $safe = [];
        foreach (explode(';', $style) as $declaration) {
            if (!str_contains($declaration, ':')) continue;
            [$property, $value] = array_map('trim', explode(':', $declaration, 2));
            $property = strtolower($property); $value = trim($value, " \t\n\r\0\x0B\"'");
            $valid = match ($property) {
                'display' => $tag === 'img' && $value === 'block',
                'float' => $tag === 'img' && in_array($value, ['left', 'right'], true),
                'color', 'background-color', 'border-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color' => preg_match('/\A(?:#[0-9a-f]{3,8}|(?:rgb|rgba)\([0-9.,% ]+\)|black|white|red|blue|green|yellow|transparent)\z/i', $value),
                'font-size' => preg_match('/\A(?:[6-9]|[1-6][0-9])(?:\.\d+)?(?:pt|px|em|rem|%)\z/i', $value),
                'font-family' => in_array(trim($value, "\"'"), self::FONTS, true),
                'font-weight' => in_array($value, ['normal', 'bold', '400', '500', '600', '700', '800', '900'], true),
                'font-style' => in_array($value, ['normal', 'italic'], true),
                'text-decoration' => in_array($value, ['none', 'underline', 'line-through'], true),
                'text-align' => in_array($value, ['left', 'center', 'right', 'justify'], true),
                'vertical-align' => in_array($value, ['top', 'middle', 'bottom', 'baseline', 'super', 'sub'], true),
                'page-break-after' => $value === 'always',
                'width' => preg_match('/\A(?:\d{1,3}(?:\.\d+)?%|\d{1,3}(?:\.\d+)?(?:px|pt|in))\z/i', $value),
                'height' => preg_match('/\A(?:auto|\d{1,3}(?:\.\d+)?(?:px|pt|in|%))\z/i', $value),
                'max-width' => preg_match('/\A(?:100%|\d{1,3}(?:\.\d+)?(?:px|pt|%))\z/i', $value),
                'line-height' => preg_match('/\A(?:normal|\d(?:\.\d+)?|\d{1,3}(?:\.\d+)?(?:px|pt|%))\z/i', $value),
                'border-collapse' => in_array($value, ['collapse', 'separate'], true),
                'table-layout' => in_array($value, ['auto', 'fixed'], true),
                'border', 'border-top', 'border-right', 'border-bottom', 'border-left' => preg_match('/\A(?:none|0|(?:\d{1,2}(?:\.\d+)?(?:px|pt)\s+(?:solid|dashed|dotted|double)\s+(?:#[0-9a-f]{3,8}|(?:rgb|rgba)\([0-9.,% ]+\)|black|white|red|blue|green|transparent)))\z/i', $value),
                'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left' => preg_match('/\A(?:0|\d{1,2}(?:\.\d+)?(?:px|pt|%))(?:\s+(?:0|\d{1,2}(?:\.\d+)?(?:px|pt|%))){0,3}\z/i', $value),
                'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left' => preg_match('/\A(?:0|auto|\d{1,3}(?:\.\d+)?(?:px|pt)|(?:100|\d{1,2}(?:\.\d+)?)%)(?:\s+(?:0|auto|\d{1,3}(?:\.\d+)?(?:px|pt)|(?:100|\d{1,2}(?:\.\d+)?)%)){0,3}\z/i', $value),
                default => false,
            };
            if ($valid) $safe[] = $property.':'.$value;
        }
        return implode(';', $safe);
    }
}
