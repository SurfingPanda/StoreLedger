<?php

namespace App\Observers;

use App\Models\MarketingActivity;
use App\Models\MarketingBarcode;
use App\Models\MarketingDocument;
use App\Models\MarketingMemo;
use App\Services\SecurityAudit;
use Illuminate\Database\Eloquent\Model;

class MarketingAuditObserver
{
    public function created(Model $model): void { $this->write($model, 'created'); }
    public function updated(Model $model): void { $this->write($model, 'updated'); }
    public function deleted(Model $model): void { $this->write($model, 'deleted'); }

    private function write(Model $model, string $action): void
    {
        if (!SecurityAudit::active()) return;

        // Report edits to free text without copying memo bodies, images or calendar notes.
        [$kind, $label, $fields, $private] = match ($model::class) {
            MarketingDocument::class => ['memo', 'title', ['title', 'status', 'tags'], ['content']],
            MarketingMemo::class => ['memo', 'subject', ['subject', 'memo_number', 'issue_date', 'status'],
                ['recipient', 'sender', 'body', 'product_table', 'activity_sections', 'month_code', 'page_number']],
            MarketingActivity::class => ['activity', 'title', ['title', 'activity_date', 'activity_type', 'starts_at', 'ends_at', 'location'], ['notes']],
            MarketingBarcode::class => ['barcode', 'label', ['label', 'barcode_value', 'product_id', 'category'], []],
        };
        $before = $action === 'created' ? [] : $model->only($fields);
        $after = $action === 'deleted' ? [] : $model->only($fields);
        if ($action === 'updated') {
            $changed = array_intersect($fields, array_keys($model->getChanges()));
            if (!$changed && (!$private || !$model->wasChanged($private))) return;
            $before = collect($changed)->mapWithKeys(fn ($key) => [$key => $model->getOriginal($key)])->all();
            $after = $model->only($changed);
        }
        if ($kind === 'memo' && isset($after['status'])) {
            $action = match ($after['status']) {
                'published' => 'published',
                'approved' => 'approved',
                default => ($before['status'] ?? null) === 'published' ? 'unpublished' : $action,
            };
        }
        SecurityAudit::record('marketing', "$kind.$action", $model, $before, $after, ['label' => $model->$label]);
    }
}
