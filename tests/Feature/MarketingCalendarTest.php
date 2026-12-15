<?php

namespace Tests\Feature;

use App\Models\MarketingActivity;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class MarketingCalendarTest extends TestCase
{
    use RefreshDatabase;

    public function test_dashboard_groups_shared_activities_into_six_calendar_weeks(): void
    {
        $this->travelTo(Carbon::parse('2026-12-28 01:00:00', 'Asia/Manila'));
        $author = User::factory()->create(['role' => User::MARKETING_ROLE]);
        $colleague = User::factory()->create(['role' => User::MARKETING_ROLE]);

        foreach ([
            [$author, '2026-12-27', 'Campaign'],
            [$author, '2027-01-01', 'Campaign'],
            [$colleague, '2027-01-01', 'Campaign'],
            [$colleague, '2027-01-03', null],
            [$colleague, '2027-01-04', 'Promotion'],
            [$author, '2027-02-07', 'Event'],
            [$author, '2027-02-08', 'Event'],
        ] as [$owner, $date, $type]) {
            MarketingActivity::create([
                'user_id' => $owner->id, 'activity_date' => $date, 'title' => 'Calendar entry', 'activity_type' => $type,
            ]);
        }

        $dashboard = $this->actingAs($author)->withoutVite()->get(route('marketing.workspace'))->assertOk();
        $weeks = $dashboard->viewData('appData')['marketingDashboard']['activityWeeks'];

        $this->assertCount(6, $weeks);
        $this->assertSame('2026-12-28', $weeks[0]['start']);
        $this->assertSame('2027-01-03', $weeks[0]['end']);
        $this->assertSame('2027-01-01', $weeks[0]['calendarDay']);
        $this->assertSame(2, $weeks[0]['counts']['Campaign']);
        $this->assertSame(1, $weeks[0]['counts']['Other']);
        $this->assertSame(1, $weeks[1]['counts']['Promotion']);
        $this->assertNull($weeks[2]['calendarDay']);
        $this->assertSame('2027-02-07', $weeks[5]['end']);
        $this->assertSame([3, 1, 0, 0, 0, 1], array_map(fn ($week) => array_sum($week['counts']), $weeks));
    }

    public function test_week_view_loads_activities_that_cross_the_month_boundary(): void
    {
        $user = User::factory()->create(['role' => User::MARKETING_ROLE]);
        foreach (['2026-12-27', '2026-12-28', '2027-01-02', '2027-01-31', '2027-02-01'] as $date) {
            MarketingActivity::create(['user_id' => $user->id, 'activity_date' => $date, 'title' => 'Calendar entry']);
        }

        $this->actingAs($user)->withoutVite()
            ->get(route('marketing.calendar', ['month' => '2027-01']))->assertOk()
            ->assertViewHas('appData.marketingCalendar.activities', fn ($entries) =>
                $entries->pluck('activity_date')->all() === ['2027-01-02', '2027-01-31']);
        $this->get(route('marketing.calendar', ['month' => '2027-01', 'view' => 'week']))->assertOk()
            ->assertViewHas('appData.marketingCalendar.activities', fn ($entries) =>
                $entries->pluck('activity_date')->all() === ['2026-12-28', '2027-01-02', '2027-01-31']);
    }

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
