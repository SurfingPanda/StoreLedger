@php($name = "activities[$activityIndex]")
<fieldset class="memo-activity-card" data-activity>
    <legend class="memo-visually-hidden" data-activity-number>Promo Activity</legend>
    <input type="hidden" name="{{ $name }}[id]" value="{{ $activity['id'] ?? '' }}">
    <div class="memo-activity-grid">
        <div class="memo-sheet-band">Key Visuals</div>
        <div class="memo-sheet-band">Details of the Activity</div>
        <div class="memo-edit-visual">
            <img data-memo-visual-preview @if($visual) src="{{ $visual }}" @else hidden @endif alt="Promo key visual">
            <label class="memo-upload">
                <input class="memo-visually-hidden" type="file" name="{{ $name }}[visual]" accept="image/jpeg,image/png" data-memo-visual-input>
                <span class="memo-btn" data-memo-visual-label>{{ $visual ? 'Change Image' : 'Add Image' }}</span>
            </label>
            <small class="memo-hint memo-upload-hint" data-memo-visual-filename aria-live="polite">JPG or PNG, up to 4 MB</small>
            @if($hasVisual)
                <label class="memo-file-remove"><input type="checkbox" name="{{ $name }}[remove_visual]" value="1" @checked($activity['remove_visual'] ?? false) data-memo-visual-remove> Remove current visual</label>
            @endif
        </div>
        <div class="memo-edit-details">
            <label class="memo-edit-promo">PROMO: <input name="{{ $name }}[title]" maxlength="100" value="{{ $activity['title'] ?? '' }}" placeholder="Promo title"></label>
            <label class="memo-edit-promo">Promo Code: <input name="{{ $name }}[code]" maxlength="80" value="{{ $activity['code'] ?? '' }}" placeholder="e.g. PRM-PRO-001"></label>
            <label class="memo-edit-promo">Promo Period: <input name="{{ $name }}[period]" maxlength="100" value="{{ $activity['period'] ?? '' }}" placeholder="e.g. November 27–30"></label>
            <label class="memo-field memo-mechanics-bullets">Promo Mechanics Bullets <small>Optional. One bullet per line, up to four.</small>
                <textarea name="{{ $name }}[mechanics_bullets]" rows="2" maxlength="300" placeholder="e.g. Available at corporate and franchise stores">{{ $activity['mechanics_bullets'] ?? '' }}</textarea>
            </label>
            <label class="memo-edit-block">Promo Mechanics
                <textarea class="memo-edit-mechanics" name="{{ $name }}[mechanics]" rows="2" maxlength="750" placeholder="Describe how the promo works">{{ $activity['mechanics'] ?? '' }}</textarea>
            </label>
            <details @if(!empty($activity['pricing_table']) || !empty($activity['allocation_table']) || !empty($activity['notes']) || !empty($activity['controls'])) open @endif>
                <summary>Pricing, allocation, and promo controls</summary>
                @include('marketing_memos.product_table', [
                    'tableName' => $name . '[pricing_table]', 'tableTitle' => 'Pricing Table',
                    'tableValue' => $activity['pricing_table'] ?? '', 'headings' => ['Description', 'Price'], 'compact' => true, 'tableVariant' => 'pricing',
                ])
                <label class="memo-field memo-wide">Allocation Notes <small>One bullet per line</small>
                    <textarea name="{{ $name }}[notes]" rows="2" maxlength="300">{{ $activity['notes'] ?? '' }}</textarea>
                </label>
                @include('marketing_memos.product_table', [
                    'tableName' => $name . '[allocation_table]', 'tableTitle' => 'Store Allocation Table',
                    'tableValue' => $activity['allocation_table'] ?? '', 'headings' => ['Product', 'NMS', 'MBS', 'Franchise Stores'], 'compact' => true, 'tableVariant' => 'allocation',
                ])
                <label class="memo-field memo-wide">Promo Controls <small>One bullet per line</small>
                    <textarea name="{{ $name }}[controls]" rows="2" maxlength="300">{{ $activity['controls'] ?? '' }}</textarea>
                </label>
            </details>
        </div>
    </div>
    <button type="button" class="memo-btn memo-action-quiet" data-remove-activity hidden>Remove Promo Activity</button>
</fieldset>
