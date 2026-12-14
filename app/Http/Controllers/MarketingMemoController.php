<?php

namespace App\Http\Controllers;

use App\Models\MarketingMemo;
use App\Services\SafeUploads;
use Dompdf\Dompdf;
use Dompdf\Options;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Throwable;

class MarketingMemoController extends Controller
{
    public function __construct(private AuthController $auth)
    {
    }

    public function index(Request $request)
    {
        $search = Str::limit(trim($request->string('q')->toString()), 120, '');
        $month = $request->integer('month');
        $status = $request->string('status')->toString();

        $memos = MarketingMemo::query()
            ->where('user_id', $request->user()->id)
            ->when($search !== '', fn ($query) => $query->where(fn ($where) => $where
                ->whereLike('memo_number', "%{$search}%")
                ->orWhereLike('subject', "%{$search}%")))
            ->when($month >= 1 && $month <= 12, fn ($query) => $query->where('month_code', $month))
            ->when(isset(MarketingMemo::STATUSES[$status]), fn ($query) => $query->where('status', $status))
            ->orderByDesc('issue_date')->orderByDesc('id')
            ->paginate(20)->withQueryString();

        return $this->page($request, 'index', compact('memos', 'search', 'month', 'status'));
    }

    public function create(Request $request)
    {
        return $this->page($request, 'form', ['memo' => new MarketingMemo([
            'sender' => 'Marketing Communications Group',
            'issue_date' => today(),
            'status' => 'draft',
        ])]);
    }

    public function store(Request $request)
    {
        return $this->save($request, new MarketingMemo);
    }

    public function show(Request $request, MarketingMemo $memo)
    {
        $this->ensureOwner($request, $memo);

        return $this->page($request, 'show', compact('memo'));
    }

    public function edit(Request $request, MarketingMemo $memo)
    {
        $this->ensureOwner($request, $memo);

        $visuals = [];
        foreach ($memo->activities() as $activity) {
            $visuals[$activity['id']] = $this->activityVisual($activity['visual_path'] ?? null);
        }

        return $this->page($request, 'form', compact('memo', 'visuals'));
    }

    public function update(Request $request, MarketingMemo $memo)
    {
        return $this->save($request, $memo);
    }

    public function pdf(Request $request, MarketingMemo $memo)
    {
        $this->ensureOwner($request, $memo);

        $activities = array_map(function (array $activity) {
            $activity['visual'] = $this->activityVisual($activity['visual_path'] ?? null);

            return $activity;
        }, $memo->activities());

        $pdf = new Dompdf(new Options(['isRemoteEnabled' => false]));
        $pdf->loadHtml($this->documentView($memo, $activities)->render(), 'UTF-8');
        $pdf->setPaper('letter');
        $pdf->render();
        $disposition = $request->boolean('download') ? 'attachment' : 'inline';

        return response($pdf->output(), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => $disposition.'; filename="'.$memo->memo_number.'.pdf"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
            'X-Frame-Options' => 'SAMEORIGIN',
        ]);
    }

    public function preview(Request $request, ?MarketingMemo $memo = null)
    {
        if ($memo) {
            $this->ensureOwner($request, $memo);
        }

        $data = $this->validateMemo($request, $memo ?? new MarketingMemo, preview: true);
        $savedActivities = array_column($memo?->activities() ?? [], null, 'id');
        $activities = [];
        foreach ($data['activities'] ?? [] as $index => $activity) {
            $localVisual = ($activity['visual'] ?? null) === 'local';
            $path = empty($activity['remove_visual']) ? ($savedActivities[$activity['id'] ?? '']['visual_path'] ?? null) : null;
            unset($activity['id'], $activity['visual'], $activity['remove_visual']);

            if (!$localVisual && !$path && !array_filter($activity, fn ($value) => $value !== null && $value !== '')) {
                continue;
            }

            $activity['visual'] = $localVisual ? null : $this->activityVisual($path);
            $activity['local_visual'] = $localVisual ? $index : null;
            $activities[] = $activity;
        }

        return response($this->documentView(new MarketingMemo($data), $activities, preview: true))
            ->header('Cache-Control', 'private, no-store');
    }

    private function documentView(MarketingMemo $memo, array $activities, bool $preview = false)
    {
        $activities = array_map(function (array $activity) {
            $activity['pricing_rows'] = $this->productRows($activity['pricing_table'] ?? null);
            $activity['allocation_rows'] = $this->productRows($activity['allocation_table'] ?? null);

            return $activity;
        }, $activities);

        $logo = 'data:image/png;base64,' . base64_encode(file_get_contents(public_path('marketing-dr-logo.png')));
        $productRows = $this->productRows($memo->product_table);

        return view('marketing_memos.print', compact('memo', 'logo', 'activities', 'productRows', 'preview'));
    }

    private function page(Request $request, string $name, array $data)
    {
        return response()->view('marketing_memos.'.$name, $data + [
            'appData' => $this->auth->appData($request, 'marketing-memos'),
        ])->header('Cache-Control', 'private, no-store');
    }

    private function activityVisual(?string $path): ?string
    {
        $disk = Storage::disk('local');
        if (!$path || !$disk->exists($path)) {
            return null;
        }

        $type = str_ends_with($path, '.png') ? 'image/png' : 'image/jpeg';

        return 'data:' . $type . ';base64,' . base64_encode($disk->get($path));
    }

    private function ensureOwner(Request $request, MarketingMemo $memo): void
    {
        abort_unless($memo->user_id === $request->user()->id, 404);
    }

    private function validateMemo(Request $request, MarketingMemo $memo, bool $preview = false): array
    {
        $presence = $preview ? 'nullable' : 'required';
        $numberRules = [$presence, 'string', 'max:80', 'regex:/\A[A-Za-z0-9][A-Za-z0-9_.-]*\z/'];
        if (!$preview) {
            $numberRules[] = Rule::unique('marketing_memos')->ignore($memo);
        }

        $data = $request->validate([
            'memo_number' => $numberRules,
            'subject' => [$presence, 'string', 'max:255'],
            'recipient' => [$presence, 'string', 'max:255'],
            'sender' => [$presence, 'string', 'max:255'],
            'issue_date' => [$presence, 'date_format:Y-m-d', 'after_or_equal:1900-01-01', 'before_or_equal:2100-12-31'],
            'month_code' => ['nullable', 'integer', 'between:1,12'],
            'page_number' => ['nullable', 'integer', 'between:1,99999'],
            'status' => [$presence, Rule::in(array_keys(MarketingMemo::STATUSES))],
            'body' => ['nullable', 'string', 'max:12000'],
            'product_table' => ['nullable', 'string', 'max:10000'],
            'activities_present' => ['sometimes', 'accepted'],
            'activities' => ['nullable', 'array', 'max:8'],
            'activities.*' => ['array:id,title,code,period,mechanics_bullets,mechanics,notes,controls,pricing_table,allocation_table,visual,remove_visual'],
            'activities.*.id' => ['nullable', 'string', 'max:40', 'distinct'],
            'activities.*.title' => ['nullable', 'string', 'max:100'],
            'activities.*.code' => ['nullable', 'string', 'max:80'],
            'activities.*.period' => ['nullable', 'string', 'max:100'],
            'activities.*.mechanics_bullets' => ['nullable', 'string', 'max:300'],
            'activities.*.mechanics' => ['nullable', 'string', 'max:750'],
            'activities.*.notes' => ['nullable', 'string', 'max:300'],
            'activities.*.controls' => ['nullable', 'string', 'max:300'],
            'activities.*.pricing_table' => ['nullable', 'string', 'max:2000'],
            'activities.*.allocation_table' => ['nullable', 'string', 'max:2000'],
            'activities.*.visual' => $preview
                ? ['nullable', 'string', Rule::in(['local'])]
                : ['nullable', 'image', 'mimes:jpg,jpeg,png', 'max:4096', 'dimensions:max_width=3000,max_height=3000'],
            'activities.*.remove_visual' => ['sometimes', 'boolean'],
        ]);

        $this->validateProductTable($data['product_table'] ?? null);
        foreach ($data['activities'] ?? [] as $index => $activity) {
            foreach (['pricing_table', 'allocation_table'] as $field) {
                $this->validateProductTable($activity[$field] ?? null, "activities.$index.$field", 5, 5, 55);
            }
            foreach (['mechanics_bullets' => 4, 'mechanics' => 16, 'notes' => 6, 'controls' => 6] as $field => $limit) {
                if (preg_match_all('/\R/u', $activity[$field] ?? '') >= $limit) {
                    throw ValidationException::withMessages(["activities.$index.$field" => 'Keep each promo short enough to fit on one PDF page. Use the memo body for longer text.']);
                }
            }
        }

        return $data;
    }

    private function save(Request $request, MarketingMemo $memo)
    {
        if ($memo->exists) {
            $this->ensureOwner($request, $memo);
        } else {
            $memo->user_id = $request->user()->id;
        }

        $data = $this->validateMemo($request, $memo);
        $activities = $data['activities'] ?? [];
        $data['body'] ??= '';
        $data['month_code'] ??= (int) substr($data['issue_date'], 5, 2);
        $disk = Storage::disk('local');
        $editing = $memo->exists;
        $newPaths = [];
        $oldPaths = [];

        try {
            foreach (array_keys($activities) as $index) {
                $field = "activities.$index.visual";
                if ($request->hasFile($field)) {
                    $path = SafeUploads::store($request->file($field), 'marketing-memos', $field);
                    if (!$path) {
                        throw ValidationException::withMessages([$field => 'The file could not be saved. Please try again.']);
                    }
                    $newPaths[$index] = $path;
                }
            }

            $memo = DB::transaction(function () use ($memo, $editing, $data, $activities, $newPaths, &$oldPaths) {
                $record = $editing ? MarketingMemo::query()->lockForUpdate()->findOrFail($memo->id) : $memo;
                $previous = array_column($record->activities(), null, 'id');
                $sections = [];
                foreach ($activities as $index => $activity) {
                    $existing = $previous[$activity['id'] ?? ''] ?? [];
                    $path = $newPaths[$index] ?? (empty($activity['remove_visual']) ? ($existing['visual_path'] ?? null) : null);
                    unset($activity['id'], $activity['visual'], $activity['remove_visual']);

                    if ($path || array_filter($activity, fn ($value) => $value !== null && $value !== '')) {
                        $sections[] = $activity + ['id' => $existing['id'] ?? (string) Str::uuid(), 'visual_path' => $path];
                    }
                }
                $oldPaths = array_diff(
                    array_filter(array_column($previous, 'visual_path')),
                    array_filter(array_column($sections, 'visual_path')),
                );
                $record->fill($data);
                $record->activity_sections = $sections;
                $record->saveOrFail();

                return $record;
            });
        } catch (Throwable $exception) {
            if ($newPaths !== []) {
                $disk->delete(array_values($newPaths));
            }
            if ($exception instanceof UniqueConstraintViolationException) {
                throw ValidationException::withMessages(['memo_number' => 'This document number is already in use.']);
            }
            throw $exception;
        }

        if ($oldPaths !== []) {
            $disk->delete($oldPaths);
        }

        return redirect()->route('marketing.memos.show', $memo)->with('success', 'Marketing memo saved.');
    }

    private function productRows(?string $productTable): array
    {
        $rows = [];
        foreach (preg_split('/\R/u', $productTable ?? '') as $line) {
            if (trim($line) !== '') {
                $rows[] = array_map('trim', explode("\t", $line));
            }
        }

        return $rows;
    }

    private function validateProductTable(?string $productTable, string $field = 'product_table', int $maxRows = 60, int $maxColumns = 8, int $maxCell = 240): void
    {
        $rows = $this->productRows($productTable);
        if ($rows === []) {
            return;
        }

        $columns = count($rows[0]);
        if ($columns < 2 || $columns > $maxColumns || count($rows) > $maxRows + 1) {
            throw ValidationException::withMessages([$field => "This table supports 2 to $maxColumns columns and up to $maxRows rows below the headings."]);
        }

        foreach ($rows as $row) {
            if (count($row) > $columns || collect($row)->contains(fn ($cell) => Str::length($cell) > $maxCell)) {
                throw ValidationException::withMessages([$field => "Rows must fit the header columns, with up to $maxCell characters per cell."]);
            }
        }
    }
}
