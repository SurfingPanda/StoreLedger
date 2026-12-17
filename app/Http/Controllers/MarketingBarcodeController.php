<?php

namespace App\Http\Controllers;

use App\Models\MarketingBarcode;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Picqer\Barcode\BarcodeGeneratorSVG;
use Symfony\Component\HttpFoundation\StreamedResponse;

class MarketingBarcodeController extends Controller
{
    public function index(Request $request, AuthController $auth): Response
    {
        return response($auth->page($request, 'marketing-barcodes', ['barcodeCategories' => MarketingBarcode::CATEGORIES, 'barcodePrefixes' => MarketingBarcode::PRODUCT_PREFIXES]))
            ->header('Cache-Control', 'private, no-store');
    }

    public function records(Request $request): JsonResponse
    {
        $orders = [
            'date-desc' => ['created_at', 'desc'], 'date-asc' => ['created_at', 'asc'],
            'creator-asc' => ['creator_name', 'asc'], 'creator-desc' => ['creator_name', 'desc'],
            'barcode-asc' => ['barcode_value', 'asc'], 'barcode-desc' => ['barcode_value', 'desc'],
            'product-asc' => ['label', 'asc'], 'product-desc' => ['label', 'desc'],
        ];
        $data = $request->validate(['sort' => ['sometimes', Rule::in(array_keys($orders))]]);
        [$column, $direction] = $orders[$data['sort'] ?? 'date-desc'];
        $records = $this->filtered($request)
            ->select(['id', 'barcode_value', 'product_id', 'label', 'category', 'created_at'])
            ->addSelect(['creator_name' => User::select('name')->whereColumn('users.id', 'marketing_barcodes.created_by')])
            ->orderBy($column, $direction)->orderBy('id', $direction)->paginate(15);
        $summary = MarketingBarcode::query()->selectRaw(
            'COUNT(*) AS barcodes, COUNT(DISTINCT category) AS categories, COUNT(DISTINCT product_id) AS products'
        )->first();

        return response()->json($records->toArray() + ['summary' => $summary->only('barcodes', 'categories', 'products')])
            ->header('Cache-Control', 'private, no-store');
    }

    public function availability(Request $request): JsonResponse
    {
        $data = $request->validate([
            'codes' => ['required', 'array', 'list', 'max:50'],
            'codes.*' => ['required', 'string', 'digits:13'],
            'products' => ['present', 'array', 'list', 'max:50'],
            'products.*' => ['required', 'string', 'max:100'],
        ]);

        return response()->json([
            'codes' => MarketingBarcode::whereIn('barcode_value', $data['codes'])->pluck('barcode_value'),
            'products' => MarketingBarcode::whereIn('registered_product_id', array_map('strtoupper', $data['products']))
                ->pluck('registered_product_id'),
        ])->header('Cache-Control', 'private, no-store');
    }

    public function storeProducts(Request $request): JsonResponse
    {
        $data = $request->validate([
            'rows' => ['required', 'array', 'list', 'max:50'],
            'rows.*' => ['required', 'array:category,barcode_value,product_id,label'],
            'rows.*.category' => ['required', Rule::in(array_keys(MarketingBarcode::PRODUCT_PREFIXES))],
            'rows.*.barcode_value' => ['required', 'string', 'regex:/\A[0-9]{13}\z/'],
            'rows.*.product_id' => ['required', 'string', 'max:100', 'regex:/\A[A-Za-z0-9][A-Za-z0-9_.-]*\z/', 'distinct:ignore_case'],
            'rows.*.label' => ['required', 'string', 'max:255'],
        ]);

        $created = DB::transaction(function () use ($data, $request) {
            $ids = [];
            foreach ($data['rows'] as $index => $row) {
                $prefix = MarketingBarcode::PRODUCT_PREFIXES[$row['category']];
                if (!str_starts_with($row['barcode_value'], $prefix)) {
                    throw ValidationException::withMessages(["rows.$index.barcode_value" => 'The barcode must start with '.$prefix.' for this category.']);
                }
                $row['product_id'] = strtoupper($row['product_id']);

                try {
                    $ids[] = MarketingBarcode::create($row + [
                        'registered_product_id' => $row['product_id'],
                        'created_by' => $request->user()->id,
                    ])->id;
                } catch (UniqueConstraintViolationException) {
                    throw ValidationException::withMessages([
                        "rows.$index.barcode_value" => 'Row '.($index + 1).' has a barcode or Product ID that is already registered.',
                    ]);
                }
            }

            return $ids;
        }, 3);

        return response()->json(['created' => count($created), 'skipped' => 0, 'ids' => $created], 201);
    }

    public function print(Request $request): Response
    {
        $ids = $this->selection($request, required: true);
        $barcodes = MarketingBarcode::whereIn('id', $ids)->orderBy('id')->get();

        return response()->view('marketing_barcodes.print', [
            'barcodes' => $barcodes, 'generator' => new BarcodeGeneratorSVG,
        ])->header('Cache-Control', 'private, no-store');
    }

    public function download(Request $request): StreamedResponse
    {
        $ids = $this->selection($request, required: false);
        $barcodes = $this->filtered($request);
        if ($ids) {
            $barcodes->whereIn('id', $ids);
        }

        return response()->streamDownload(function () use ($barcodes) {
            $output = fopen('php://output', 'w');
            fputcsv($output, ['Barcode', 'Product ID', 'Item Product', 'Created'], escape: '');
            foreach ($barcodes->lazyById() as $barcode) {
                $label = $barcode->label ?? '';
                if (preg_match('/^[\p{Z}\s]*[=+@-]/u', $label) || preg_match('/^[\t\r\n]/', $label)) {
                    $label = "'".$label;
                }
                fputcsv($output, [$barcode->barcode_value, $barcode->product_id, $label, $barcode->created_at->toDateString()], escape: '');
            }
            fclose($output);
        }, 'barcodes.csv', ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'private, no-store']);
    }

    private function filtered(Request $request): Builder
    {
        $filters = $request->validate([
            'q' => ['nullable', 'string', 'max:120'],
            'category' => ['nullable', Rule::in(array_keys(MarketingBarcode::CATEGORIES))],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $search = $filters['q'] ?? '';
        $category = $filters['category'] ?? null;

        return MarketingBarcode::query()
            ->when($category, fn ($query) => $query->where('category', $category))
            ->when($search !== '', fn ($query) => $query->where(fn ($where) => $where
                ->whereLike('barcode_value', '%'.$search.'%')
                ->orWhereLike('product_id', '%'.$search.'%')
                ->orWhereLike('label', '%'.$search.'%')));
    }

    private function selection(Request $request, bool $required): array
    {
        if (is_string($request->input('ids'))) {
            $request->merge(['ids' => explode(',', $request->input('ids'), 501)]);
        }

        $data = $request->validate([
            'ids' => [$required ? 'required' : 'sometimes', 'array', 'list', 'min:1', 'max:500'],
            'ids.*' => ['required', 'integer', 'min:1', 'distinct'],
        ]);

        return $data['ids'] ?? [];
    }
}
