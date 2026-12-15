<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class MarketingCalendarTest extends TestCase
{
    use RefreshDatabase;

    public function test_marketing_can_share_activities_but_only_the_creator_can_change_them(): void
    {
        $calendar = route('marketing.calendar', ['month' => '2026-12']);
        $endpoint = route('marketing.activities.store');
        $author = User::factory()->create(['role' => User::MARKETING_ROLE]);
        $colleague = User::factory()->create(['role' => User::MARKETING_ROLE]);

        $this->get($calendar)->assertRedirect(route('login'));
        $this->actingAs(User::factory()->create(['role' => 'admin']))->get($calendar)->assertForbidden();
        $this->postJson($endpoint, [])->assertForbidden();

        $this->actingAs($author)->withoutVite();
        $this->postJson($endpoint, ['title' => 'Campaign launch', 'activity_date' => '2026-12-32'])
            ->assertUnprocessable()->assertJsonValidationErrors('activity_date');
        $this->postJson($endpoint, ['title' => 'Campaign launch', 'activity_date' => '2026-12-31', 'ends_at' => '10:00'])
            ->assertUnprocessable()->assertJsonValidationErrors('starts_at');
        $this->postJson($endpoint, ['title' => 'Campaign launch', 'activity_date' => '2026-12-31', 'starts_at' => '11:00', 'ends_at' => '10:00'])
            ->assertUnprocessable()->assertJsonValidationErrors('ends_at');
        $activity = $this->postJson($endpoint, [
            'title' => 'Campaign launch',
            'activity_date' => '2026-12-31',
            'notes' => 'Send materials to stores.',
            'activity_type' => 'Campaign',
            'starts_at' => '09:00',
            'ends_at' => '10:00',
            'location' => 'Facebook',
        ])->assertCreated()->json('id');
        $this->get($calendar)->assertOk()->assertViewHas('appData.marketingCalendar.activities.0.editable', true);

        $this->actingAs($colleague)->get($calendar)->assertOk()
            ->assertViewHas('appData.marketingCalendar.activities.0.title', 'Campaign launch')
            ->assertViewHas('appData.marketingCalendar.activities.0.activity_type', 'Campaign')
            ->assertViewHas('appData.marketingCalendar.activities.0.starts_at', '09:00')
            ->assertViewHas('appData.marketingCalendar.activities.0.ends_at', '10:00')
            ->assertViewHas('appData.marketingCalendar.activities.0.location', 'Facebook')
            ->assertViewHas('appData.marketingCalendar.activities.0.editable', false);
        $this->putJson("$endpoint/$activity", [])->assertForbidden();
        $this->deleteJson("$endpoint/$activity")->assertForbidden();

        $this->actingAs($author)->postJson("$endpoint/$activity", [
            '_method' => 'PUT',
            'title' => 'Campaign launch',
            'activity_date' => '2027-01-01',
        ])->assertOk()->assertJsonPath('activity_date', '2027-01-01');
        $this->get($calendar)->assertViewHas('appData.marketingCalendar.activities', fn ($activities) => $activities->isEmpty());
        $this->get(route('marketing.calendar', ['month' => '2027-01']))
            ->assertViewHas('appData.marketingCalendar.activities.0.id', $activity);
        $this->putJson("$endpoint/$activity", [
            'title' => 'Campaign launch',
            'activity_date' => '2027-01-01',
            'starts_at' => null,
            'ends_at' => null,
        ])->assertOk();
        $this->get(route('marketing.calendar', ['month' => '2027-01']))
            ->assertViewHas('appData.marketingCalendar.activities.0.starts_at', null)
            ->assertViewHas('appData.marketingCalendar.activities.0.ends_at', null);
        $this->postJson("$endpoint/$activity", ['_method' => 'DELETE'])->assertOk();
        $this->assertDatabaseMissing('marketing_activities', ['id' => $activity]);
    }
}
