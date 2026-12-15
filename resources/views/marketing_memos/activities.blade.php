@php
    $savedActivities = array_column($memo->activities(), null, 'id');
    $activityRows = old('activities_present')
        ? array_map(fn (array $row) => array_filter($row, 'is_scalar'), array_filter((array) old('activities', []), 'is_array'))
        : $memo->activities();
@endphp
<section class="memo-wide memo-activities" data-activities>
    <input type="hidden" name="activities_present" value="1">
    <div data-activity-list>
        @foreach(array_values($activityRows ?: [[]]) as $activityIndex => $activity)
            @include('marketing_memos.activity_fields', [
                'activityIndex' => $activityIndex,
                'activity' => $activity,
                'hasVisual' => !empty($savedActivities[$activity['id'] ?? '']['visual_path']),
                'visual' => $visuals[$activity['id'] ?? ''] ?? null,
            ])
        @endforeach
    </div>
    <template data-activity-template>
        @include('marketing_memos.activity_fields', ['activityIndex' => '__INDEX__', 'activity' => [], 'hasVisual' => false, 'visual' => null])
    </template>
    <button type="button" class="memo-btn" data-add-activity hidden>Add Promo Activity</button>
</section>
