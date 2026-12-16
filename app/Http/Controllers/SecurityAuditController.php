<?php
namespace App\Http\Controllers;

use App\Services\TableSort;

use App\Models\SecurityAuditLog;
use App\Services\SecurityAudit;
use App\Services\RequestModule;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class SecurityAuditController extends Controller
{
    public function index(Request $request)
    {
        abort_unless($request->user()->role === 'admin', 403);
        $data = $request->validate(['category' => ['nullable', Rule::in(['all', ...SecurityAudit::CATEGORIES])],
            'outcome' => ['nullable', 'in:all,success,failure,denied'], 'event' => ['nullable', 'string', 'max:80'],
            'search' => ['nullable', 'string', 'max:150'], 'page' => ['nullable', 'integer', 'min:1'],
            'actor_id' => ['nullable', 'integer', 'min:1'],
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d', Rule::when($request->filled('date_from'), 'after_or_equal:date_from')]]);
        $activity = SecurityAuditLog::whereIn('category', SecurityAudit::CATEGORIES)
            ->where(fn ($q) => $q->where('category', '!=', 'authentication')->orWhere('event', 'auth.password_reset_completed'))
            ->where('event', '!=', 'email.retry_requested');
        $query = clone $activity;
        if (isset($data['actor_id'])) $query->where('actor_id', $data['actor_id']);
        if (($data['category'] ?? 'all') !== 'all') $query->where('category', $data['category']);
        if (($data['outcome'] ?? 'all') !== 'all') $query->where('outcome', $data['outcome']);
        if (!empty($data['event'])) $query->where('event', $data['event']);
        if (isset($data['search'])) {
            $search = '%'.addcslashes($data['search'], '%_\\').'%';
            $query->where(fn ($query) => $query->where('actor_name', 'like', $search)->orWhere('actor_email', 'like', $search)
                ->orWhere('metadata->label', 'like', $search)
                ->orWhere('category', 'like', $search)->orWhere('event', 'like', $search)
                ->orWhere('module', 'like', $search)->orWhere('before', 'like', $search)->orWhere('after', 'like', $search));
        }
        if (!empty($data['date_from'])) $query->where('occurred_at', '>=', CarbonImmutable::parse($data['date_from'], 'Asia/Manila')->startOfDay()->setTimezone(config('app.timezone')));
        if (!empty($data['date_to'])) $query->where('occurred_at', '<=', CarbonImmutable::parse($data['date_to'], 'Asia/Manila')->endOfDay()->setTimezone(config('app.timezone')));
        TableSort::apply($query, $request, ['occurred_at' => 'occurred_at', 'actor_name' => 'actor_name', 'event' => 'event', 'outcome' => 'outcome', 'target' => 'subject_type', 'ip_address' => 'ip_address'], 'occurred_at', 'desc');
        $records = $query->paginate($this->pageSize($request, 20))->through(function ($log) {
            $row = $log->only(['id', 'actor_id', 'actor_name', 'actor_email', 'actor_role', 'category', 'event',
                'outcome', 'module', 'record_id', 'before', 'after', 'occurred_at']);
            $row['metadata'] = array_intersect_key($log->metadata ?? [], array_flip(['source', 'label']));
            $row['module_label'] = RequestModule::LABELS[$log->module] ?? null;
            $row['detail_url'] = $log->event !== 'request.deleted' && $log->record_id && array_key_exists($log->module ?? '', RequestModule::LABELS) ? route($log->module.'.detail', $log->record_id) : null;
            return $row;
        });
        $since = now()->subDay();
        // Show each person once, using the latest recorded identity even for renamed accounts.
        $actors = SecurityAuditLog::whereIn('id', (clone $activity)->selectRaw('MAX(id)')
            ->whereNotNull('actor_id')->groupBy('actor_id'))
            ->orderBy('actor_name')->get(['actor_id', 'actor_name', 'actor_email']);
        return response()->json(['records' => $records, 'events' => (clone $activity)->distinct()->orderBy('event')->pluck('event'),
            'actors' => $actors,
            'summary' => ['total' => (clone $activity)->count(),
                'changes_24h' => (clone $activity)->where('occurred_at', '>=', $since)->count()],
            'updated_at' => now()->toIso8601String()])->header('Cache-Control', 'private, no-store');
    }
}
