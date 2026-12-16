<?php

namespace Tests\Feature;

use App\Models\MarketingDocument;
use App\Models\MarketingMemo;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class MarketingMemosTest extends TestCase
{
    use RefreshDatabase;

    public function test_marketing_signs_in_to_its_dashboard_and_operations_routes_are_forbidden(): void
    {
        $user = User::factory()->create(['role' => User::MARKETING_ROLE, 'password' => 'known-password']);

        $this->get('/dashboard')->assertRedirect('/login');
        $this->postJson('/login', ['email' => $user->email, 'password' => 'known-password'])
            ->assertOk()->assertJsonPath('redirect', route('marketing.workspace'));
        $this->get('/login')->assertRedirect(route('marketing.workspace'));
        $this->withoutVite()->get('/marketing')->assertOk()
            ->assertViewHas('appData.marketingDashboard', fn ($dashboard) =>
                $dashboard['savedCount'] === 0 && $dashboard['recentMemos']->isEmpty()
            );

        foreach (['/dashboard', '/dashboard/records', '/directory/records', '/notifications', '/settings/notifications', '/users', '/water/records/999/details', '/internet-soa/999/attachment'] as $path) {
            $this->getJson($path)->assertForbidden();
        }
        $this->postJson('/utak-pos/records', [])->assertForbidden();
        $this->postJson('/logout')->assertOk();
        $this->assertGuest();
    }

    public function test_marketing_dashboard_shows_only_the_signed_in_users_saved_memos(): void
    {
        $this->freezeTime();
        $author = User::factory()->create(['role' => User::MARKETING_ROLE]);
        $other = User::factory()->create(['role' => User::MARKETING_ROLE]);
        $old = MarketingDocument::create(['user_id' => $author->id, 'title' => 'Older memo', 'content' => '<p>Old</p>']);
        $old->forceFill(['updated_at' => now()->startOfMonth()->subDay()])->save();
        $recent = MarketingDocument::create(['user_id' => $author->id, 'title' => 'Recent memo', 'content' => '<p>New</p>']);
        MarketingDocument::create(['user_id' => $other->id, 'title' => 'Private memo', 'content' => '<p>Private</p>']);

        $this->get('/marketing')->assertRedirect('/login');
        $this->actingAs(User::factory()->create(['role' => 'admin']))->get('/marketing')->assertForbidden();
        $this->actingAs($author)->withoutVite()->get('/marketing')->assertOk()
            ->assertViewHas('appData.marketingDashboard', fn ($dashboard) =>
                $dashboard['savedCount'] === 2
                && $dashboard['updatedThisMonth'] === 1
                && $dashboard['recentMemos']->modelKeys() === [$recent->id, $old->id]
            )->assertDontSee('Private memo');
    }

    public function test_image_layout_survives_document_save_and_pdf_rendering(): void
    {
        $this->actingAs(User::factory()->create(['role' => User::MARKETING_ROLE]));
        $src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
        $payload = [
            'title' => 'Campaign visuals',
            'content' => '<p style="float:left;display:block">Overview</p>'
                .'<img src="'.$src.'" style="display:block;margin:0px auto;width:25%;position:absolute">'
                .'<table><tr><td><img src="'.$src.'" style="display:block;float:right;margin:0px 0px 6px 12px;width:30%">Details</td></tr></table>',
        ];
        $this->postJson('/marketing/documents', $payload)->assertCreated();
        $html = MarketingDocument::sole()->content;
        $this->assertStringContainsString('<p>Overview</p>', $html);
        $this->assertStringContainsString('display:block;margin:0px auto;width:25%', $html);
        $this->assertStringContainsString('display:block;float:right;margin:0px 0px 6px 12px;width:30%', $html);
        $this->assertStringNotContainsString('position:', $html);
        $this->post('/marketing/documents/pdf', ['title' => $payload['title'], 'content' => $html])
            ->assertOk()->assertHeader('Content-Type', 'application/pdf');
    }

    public function test_document_registry_filters_and_sorts_the_signed_in_users_memos(): void
    {
        $author = User::factory()->create(['role' => User::MARKETING_ROLE]);
        $other = User::factory()->create(['role' => User::MARKETING_ROLE]);
        $this->freezeTime();

        for ($number = 1; $number <= 12; $number++) {
            $memo = new MarketingDocument([
                'user_id' => $author->id, 'title' => sprintf('Campaign %02d', $number), 'content' => '<p>Memo</p>',
            ]);
            $memo->forceFill([
                'updated_at' => now()->addMinutes($number),
                'status' => $number === 1 ? 'draft' : 'published',
            ])->save();
        }
        MarketingDocument::create(['user_id' => $other->id, 'title' => 'Campaign 00', 'content' => '<p>Private</p>', 'status' => 'published']);
        MarketingDocument::create(['user_id' => $author->id, 'title' => 'Unrelated memo', 'content' => '<p>Memo</p>', 'status' => 'published']);

        $query = ['registry' => 1, 'q' => 'Campaign', 'sort' => 'title', 'per_page' => 10];
        $response = $this->actingAs($author)->withoutVite()->get(route('marketing.memo.create', $query))
            ->assertOk()->assertViewHas('appData.memoSort', 'title');
        $registry = $response->viewData('appData')['memoRegistry'];
        $this->assertSame(12, $registry->total());
        $this->assertCount(10, $registry);
        $this->assertSame('Campaign 01', $registry->first()->title);
        $this->get($registry->nextPageUrl())->assertOk()
            ->assertViewHas('appData.memoRegistry', fn ($memos) => $memos->pluck('title')->all() === ['Campaign 11', 'Campaign 12']);

        $published = $this->get(route('marketing.memo.create', $query + ['status' => 'published']))
            ->assertOk()->assertViewHas('appData.memoStatusFilter', 'published')->viewData('appData')['memoRegistry'];
        $this->assertSame(11, $published->total());
        $this->assertSame('Campaign 02', $published->first()->title);
        $this->get($published->nextPageUrl())->assertOk()->assertViewHas('appData.memoStatusFilter', 'published')
            ->assertViewHas('appData.memoRegistry', fn ($memos) => $memos->pluck('title')->all() === ['Campaign 12']);

        $this->get(route('marketing.memo.create', array_replace($query, ['sort' => 'unknown', 'status' => 'unknown', 'per_page' => 1000])))->assertOk()
            ->assertViewHas('appData.memoSort', 'updated')
            ->assertViewHas('appData.memoStatusFilter', '')
            ->assertViewHas('appData.memoRegistry', fn ($memos) => $memos->perPage() === 25 && $memos->first()->title === 'Campaign 12');
    }

    public function test_only_the_owner_can_publish_a_memo_and_existing_tags_are_preserved(): void
    {
        $owner = User::factory()->create(['role' => User::MARKETING_ROLE]);
        $memo = MarketingDocument::create(['user_id' => $owner->id, 'title' => 'Promo', 'content' => '<p>Sale</p>', 'tags' => ['Holiday']]);
        $url = route('marketing.documents.publish', $memo);
        $this->actingAs(User::factory()->create(['role' => User::MARKETING_ROLE]))->postJson($url)->assertNotFound();
        $this->assertSame('draft', $memo->refresh()->status);
        $this->actingAs($owner)->postJson($url)->assertOk();
        $this->assertSame('published', $memo->refresh()->status);
        $this->assertSame(['Holiday'], $memo->tags);
        $this->postJson(route('marketing.documents.details', $memo), ['tags' => ['Sale']])->assertOk();
        $this->assertSame(['Sale'], $memo->refresh()->tags);
        $this->assertSame('published', $memo->status);
        $this->postJson(route('marketing.documents.duplicate', $memo))->assertCreated();
        $this->assertSame('draft', MarketingDocument::whereKeyNot($memo->id)->sole()->status);
    }

    public function test_document_registry_stores_status_and_tags_for_the_memo_owner(): void
    {
        $author = User::factory()->create(['role' => User::MARKETING_ROLE]);
        $other = User::factory()->create(['role' => User::MARKETING_ROLE]);
        $memo = MarketingDocument::create(['user_id' => $author->id, 'title' => 'Holiday promo', 'content' => '<p>Memo</p>']);
        $url = route('marketing.documents.details', $memo);
        $details = ['status' => 'published', 'tags' => ['Holiday', 'Campaign', 'holiday']];

        $this->assertSame('draft', $memo->refresh()->status);
        $this->actingAs($other)->postJson($url, $details)->assertNotFound();
        $this->actingAs($author)->postJson($url, ['status' => 'unknown', 'tags' => ['too,long']])
            ->assertUnprocessable()->assertJsonValidationErrors(['status', 'tags.0']);
        $this->postJson($url, $details)->assertOk();

        $this->withoutVite()->get(route('marketing.memo.create', ['registry' => 1]))->assertOk()
            ->assertViewHas('appData.memoRegistry', fn ($registry) => $registry->first()->status === 'published'
                && $registry->first()->tags === ['Holiday', 'Campaign']);

        $copyId = $this->postJson(route('marketing.documents.duplicate', $memo))->assertCreated()->json('document_id');
        $copy = MarketingDocument::findOrFail($copyId);
        $this->assertSame('draft', $copy->status);
        $this->assertSame(['Holiday', 'Campaign'], $copy->tags);
        $this->assertSame('published', $memo->fresh()->status);
        $this->postJson($url, ['status' => 'in_review', 'tags' => []])->assertOk();
        $this->assertSame([], $memo->fresh()->tags);
    }

    public function test_marketing_can_edit_its_own_profile_and_password(): void
    {
        $user = User::factory()->create(['role' => User::MARKETING_ROLE, 'password' => 'original-password']);

        $this->actingAs($user)->withoutVite()->get('/settings?tab=profile')
            ->assertOk()->assertViewHas('appData', fn ($data) => $data['page'] === 'settings');
        $this->getJson('/settings/profile')->assertOk()->assertJsonPath('user.email', $user->email);
        $this->postJson('/settings/profile', [
            'name' => 'Updated Marketing',
            'email' => $user->email,
            'role' => 'admin',
        ])->assertOk()->assertJsonPath('user.role', User::MARKETING_ROLE);
        $this->assertDatabaseHas('users', ['id' => $user->id, 'name' => 'Updated Marketing', 'email' => $user->email]);

        $this->postJson('/settings/password', [
            'current_password' => 'original-password',
            'password' => 'new-marketing-password',
            'password_confirmation' => 'new-marketing-password',
        ])->assertOk();
        $this->assertTrue(Hash::check('new-marketing-password', $user->fresh()->password));
        $this->postJson('/settings/notifications', [])->assertForbidden();
    }

    public function test_marketing_can_create_and_view_its_own_memos(): void
    {
        Storage::fake('local');
        $author = User::factory()->create(['role' => User::MARKETING_ROLE]);
        $other = User::factory()->create(['role' => User::MARKETING_ROLE]);
        $payload = [
            'memo_number' => 'MEMO-MKT-001',
            'recipient' => 'Store managers',
            'sender' => 'Marketing Communications Group',
            'subject' => 'Campaign schedule',
            'issue_date' => '2026-12-03',
            'status' => 'draft',
            'body' => "First line\nSecond line",
            'product_table' => "Product\tPrice\nSample cake\t199",
        ];

        $this->actingAs($author)->postJson('/marketing/memos', [])
            ->assertUnprocessable()->assertJsonValidationErrors(['memo_number', 'recipient', 'subject', 'sender', 'issue_date']);
        $this->get(route('marketing.memos.create'))->assertOk()->assertSee('New Memo')
            ->assertSee('Add Promo Activity')->assertSee('Pricing Table')->assertSee('Store Allocation Table');
        $this->post(route('marketing.memos.store'), $payload + [
            'user_id' => $other->id,
            'activities' => [[
                'title' => 'Launch offer',
                'pricing_table' => "Description\tPrice\nOffer\t195",
                'allocation_table' => "Store\tQty\nSample Store\t3",
                'visual' => UploadedFile::fake()->image('visual.png', 120, 120),
            ]],
        ])->assertSessionHasNoErrors()->assertRedirect();

        $memo = MarketingMemo::sole();
        $this->assertSame($author->id, $memo->user_id);
        $this->assertSame(12, $memo->month_code);
        $activity = $memo->activities()[0];
        $this->assertSame('Launch offer', $activity['title']);
        $this->assertSame("Store\tQty\nSample Store\t3", $activity['allocation_table']);
        Storage::disk('local')->assertExists($activity['visual_path']);

        $this->get(route('marketing.memos', ['q' => 'Campaign', 'month' => 12, 'status' => 'draft']))
            ->assertOk()->assertSee($memo->memo_number);
        $this->get(route('marketing.memos', ['month' => 3]))->assertOk()->assertDontSee($memo->memo_number);
        $this->get(route('marketing.memos.show', $memo))->assertOk()->assertSee('Download PDF');
        $this->get(route('marketing.memos.edit', $memo))->assertOk()->assertSee('Launch offer');
        $this->post(route('marketing.memos.preview', $memo), [
            'subject' => 'Unsaved edits',
            'activities' => [['id' => $activity['id'], 'title' => 'Revised offer', 'remove_visual' => '1']],
        ], ['Accept' => 'application/json'])->assertOk()
            ->assertSee('Unsaved edits')->assertSee('Revised offer')->assertDontSee('alt="Promo key visual"', false);
        $this->assertSame('Campaign schedule', $memo->refresh()->subject);
        $this->assertSame($activity, $memo->activities()[0]);
        Storage::disk('local')->assertExists($activity['visual_path']);
        $response = $this->get(route('marketing.memos.pdf', ['memo' => $memo, 'download' => 1]));
        $response->assertOk()->assertHeader('Content-Type', 'application/pdf')->assertDownload('MEMO-MKT-001.pdf');
        $this->assertStringStartsWith('%PDF-', $response->getContent());

        $this->actingAs($other)->get(route('marketing.memos'))->assertOk()->assertDontSee($memo->memo_number);
        $this->get(route('marketing.memos.show', $memo))->assertNotFound();
        $this->get(route('marketing.memos.edit', $memo))->assertNotFound();
        $this->get(route('marketing.memos.pdf', $memo))->assertNotFound();
        $this->postJson(route('marketing.memos.preview', $memo))->assertNotFound();
        $this->put(route('marketing.memos.update', $memo), $payload)->assertNotFound();

        $this->actingAs($author)->put(route('marketing.memos.update', $memo), array_replace($payload, [
            'status' => 'published',
            'activities' => [['id' => $activity['id'], 'title' => 'Revised offer']],
        ]))->assertSessionHasNoErrors()->assertRedirect(route('marketing.memos.show', $memo));
        $this->assertSame($activity['visual_path'], $memo->refresh()->activities()[0]['visual_path']);
        $this->actingAs($other)->get(route('marketing.memos.pdf', $memo))->assertNotFound();
    }

    public function test_marketing_can_preview_an_incomplete_memo_with_a_browser_local_visual(): void
    {
        Storage::fake('local');
        config(['security.uploads.driver' => 'defender', 'security.uploads.defender_binary' => PHP_BINARY]);
        Process::fake([Process::result(exitCode: 2)]);
        $author = User::factory()->create(['role' => User::MARKETING_ROLE]);
        $url = route('marketing.memos.preview');

        $this->actingAs($author)->withoutVite()->get(route('marketing.memos.create'))
            ->assertOk()->assertSee('data-open-memo-preview', false)->assertSee($url);
        $response = $this->post($url, [
            'body' => 'Unsaved memo <script>alert(1)</script>',
            'activities' => [
                0 => ['title' => 'Launch offer', 'pricing_table' => "Description\tPrice\nOffer\t195"],
                4 => ['visual' => 'local'],
            ],
        ], ['Accept' => 'application/json']);

        $response->assertOk()->assertSee('Unsaved memo')->assertSee('Launch offer')->assertSee('195')
            ->assertSee('data-memo-local-visual="4"', false)->assertDontSee('<script>', false);

        $this->post($url, [
            'activities' => [['visual' => UploadedFile::fake()->image('visual.png', 120, 120)]],
        ], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors('activities.0.visual');

        Process::assertNothingRan();
        $this->post(route('marketing.memos.store'), [
            'memo_number' => 'MEMO-PREVIEW',
            'recipient' => 'Store managers',
            'sender' => 'Marketing Communications Group',
            'subject' => 'Campaign schedule',
            'issue_date' => '2026-12-14',
            'status' => 'draft',
            'activities' => [['visual' => UploadedFile::fake()->image('visual.png', 120, 120)]],
        ], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors('activities.0.visual');
        Process::assertRan(fn ($process) => in_array('-Scan', $process->command, true));
        $this->assertDatabaseCount('marketing_memos', 0);
        $this->assertSame([], Storage::disk('local')->allFiles('marketing-memos'));
    }

    public function test_memo_routes_require_an_active_marketing_account(): void
    {
        $this->get('/marketing/memos')->assertRedirect('/login');
        $this->postJson('/marketing/memos')->assertUnauthorized();

        foreach (array_diff(User::ROLES, [User::MARKETING_ROLE]) as $role) {
            $this->actingAs(User::factory()->create(['role' => $role]));
            $this->get('/marketing/memos')->assertForbidden();
            $this->postJson('/marketing/memos')->assertForbidden();
        }

        $this->actingAs(User::factory()->create(['role' => User::MARKETING_ROLE, 'is_active' => false]));
        $this->postJson('/marketing/memos')->assertUnauthorized();
        $this->assertDatabaseCount((new MarketingMemo)->getTable(), 0);
    }
}
