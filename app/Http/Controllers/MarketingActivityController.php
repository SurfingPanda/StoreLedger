<?php

namespace App\Http\Controllers;

use App\Models\MarketingActivity;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;
use Illuminate\View\View;

class MarketingActivityController extends Controller
{
    public function index(Request $request, AuthController $auth): View
    {
        $today = now('Asia/Manila');
        $validated = $request->validate(['month' => ['sometimes', 'required', 'date_format:Y-m', 'regex:/^[1-9][0-9]{3}-[0-9]{2}$/']]);
        $month = Carbon::createFromFormat('!Y-m', $validated['month'] ?? $today->format('Y-m'), $today->timezone);
        $start = $month->copy();
        $end = $month->copy()->endOfMonth();
        if ($request->query('view') === 'week') {
            $start->startOfWeek(Carbon::MONDAY);
            $end->endOfWeek(Carbon::SUNDAY);
        }
        $activities = MarketingActivity::query()
            ->whereBetween('activity_date', [$start->toDateString(), $end->toDateString()])
            ->orderBy('activity_date')->orderBy('id')->get();

        return $auth->page($request, 'marketing-calendar', [
            'marketingCalendar' => [
                'month' => $month->format('Y-m'),
                'today' => $today->toDateString(),
                'activityTypes' => MarketingActivity::TYPES,
                'activities' => $activities->map(fn (MarketingActivity $activity) => [
                    ...$activity->only('id', 'activity_date', 'title', 'notes', 'activity_type', 'location'),
                    'starts_at' => $this->shortTime($activity->starts_at),
                    'ends_at' => $this->shortTime($activity->ends_at),
                    'editable' => (int) $activity->user_id === (int) $request->user()->id,
                ]),
            ],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $activity = MarketingActivity::create($this->validatedActivity($request) + ['user_id' => $request->user()->id]);

        return response()->json($activity->only('id', 'activity_date'), 201);
    }

    public function update(Request $request, MarketingActivity $activity): JsonResponse
    {
        abort_unless((int) $activity->user_id === (int) $request->user()->id, 403);
        $request->mergeIfMissing([
            'starts_at' => $this->shortTime($activity->starts_at),
            'ends_at' => $this->shortTime($activity->ends_at),
        ]);
        $activity->update($this->validatedActivity($request));

        return response()->json($activity->only('id', 'activity_date'));
    }

    public function destroy(Request $request, MarketingActivity $activity): JsonResponse
    {
        abort_unless((int) $activity->user_id === (int) $request->user()->id, 403);
        $activity->delete();

        return response()->json(['id' => $activity->id]);
    }

    private function validatedActivity(Request $request): array
    {
        return $request->validate([
            'activity_date' => ['required', 'date_format:Y-m-d', 'regex:/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/'],
            'title' => ['required', 'string', 'max:120'],
            'activity_type' => ['nullable', 'string', Rule::in(MarketingActivity::TYPES)],
            'starts_at' => ['required_with:ends_at', 'nullable', 'date_format:H:i'],
            'ends_at' => ['nullable', 'date_format:H:i', 'after:starts_at'],
            'location' => ['nullable', 'string', 'max:160'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
    }

    private function shortTime(?string $time): ?string
    {
        return $time === null ? null : substr($time, 0, 5);
    }
}
