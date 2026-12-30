<?php

namespace Tests\Feature;

use App\Models\InternetSoa;
use App\Models\StoreBillingAccount;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class InternetSoaTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
    }

    private function payload(): array
    {
        return ['store_name' => 'BW Makati', 'amount' => '1899.50', 'due_date' => '2026-12-15',
            'soa' => UploadedFile::fake()->create('internet-soa.pdf', 20, 'application/pdf'),
            'purchase_request' => UploadedFile::fake()->create('purchase-request.pdf', 20, 'application/pdf')];
    }

    public function test_admin_can_save_list_and_download_an_soa(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $payload = $this->payload();
        unset($payload['purchase_request']);
        $this->actingAs($admin)->post('/internet-soa/records', $payload, ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonPath('status', 'awaiting_voucher');
        $record = InternetSoa::firstOrFail();
        $this->assertDatabaseHas('internet_soas', ['store_name' => 'BW Makati', 'amount' => '1899.50', 'due_date' => '2026-12-15', 'created_by' => $admin->id]);
        Storage::disk('local')->assertExists($record->attachment_path);
        $this->getJson('/internet-soa/records')->assertOk()->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.attachment_name', 'internet-soa.pdf')
            ->assertJsonMissingPath('data.0.attachment_path');
        $this->get(route('internet-soa.attachment', $record))->assertOk()->assertDownload('internet-soa.pdf');
        $this->withoutVite()->get('/internet-soa')->assertOk()->assertViewHas('appData', fn ($data) => $data['page'] === 'internet-soa');
        $this->actingAs(User::factory()->create(['role' => 'accounting']))->getJson('/internet-soa/records')->assertOk();
        $this->get(route('internet-soa.attachment', $record))->assertOk();
        Storage::disk('local')->delete($record->attachment_path);
        $this->get(route('internet-soa.attachment', $record))->assertNotFound();
    }

    public function test_guests_are_blocked_and_only_admins_can_create_records(): void
    {
        $this->get('/internet-soa')->assertRedirect('/login');
        $this->getJson('/internet-soa/records')->assertUnauthorized();
        $this->getJson('/internet-soa/1/attachment')->assertUnauthorized();
        $this->postJson('/internet-soa/records', [])->assertUnauthorized();
        foreach (['accounting', 'finance', 'rso', 'it'] as $role) {
            $this->actingAs(User::factory()->create(['role' => $role]))
                ->post('/internet-soa/records', $this->payload(), ['Accept' => 'application/json'])->assertForbidden();
        }
        $this->assertDatabaseCount('internet_soas', 0);
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    public function test_only_an_admin_with_the_passcode_can_delete_an_unprocessed_request(): void
    {
        config(['security.internet_soa_delete_passcode' => '8080']);
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($admin)->post('/internet-soa/records', $this->payload(), ['Accept' => 'application/json'])->assertCreated();
        $record = InternetSoa::firstOrFail();
        $url = '/internet-soa/records/'.$record->id.'/delete';
        $payload = ['passcode' => '8080', 'workflow_version' => $record->workflow_version];

        $this->actingAs(User::factory()->create(['role' => 'accounting']))->postJson($url, $payload)->assertForbidden();
        $this->actingAs($admin)->postJson($url, array_replace($payload, ['passcode' => '8081']))
            ->assertUnprocessable()->assertJsonValidationErrors('passcode');
        $this->postJson($url, array_replace($payload, ['workflow_version' => $record->workflow_version + 1]))->assertConflict();
        $this->assertNotSoftDeleted($record);
        $this->getJson('/internet-soa/records')->assertOk()->assertJsonPath('data.0.can_delete', true);

        $this->postJson($url, $payload)->assertOk();
        $this->assertSoftDeleted($record);
        Storage::disk('local')->assertExists($record->attachment_path);
        $this->getJson('/internet-soa/records')->assertOk()->assertJsonPath('total', 0);
        $this->getJson('/dashboard/records?module=internet-soa')->assertOk()->assertJsonPath('summary.total_count', 0);
        $this->getJson(route('internet-soa.details', $record))->assertNotFound();
        $this->assertDatabaseHas('security_audit_logs', ['event' => 'request.deleted', 'actor_id' => $admin->id, 'record_id' => $record->id]);
    }

    public function test_processed_and_paid_requests_cannot_be_deleted(): void
    {
        config(['security.internet_soa_delete_passcode' => '8080']);
        $this->actingAs(User::factory()->create(['role' => 'admin']))
            ->post('/internet-soa/records', $this->payload(), ['Accept' => 'application/json'])->assertCreated();
        $record = InternetSoa::firstOrFail();
        foreach (['vouchered', 'paid'] as $status) {
            $record->status = $status;
            $record->save();
            $this->getJson('/internet-soa/records')->assertOk()->assertJsonPath('data.0.can_delete', false);
            $this->postJson('/internet-soa/records/'.$record->id.'/delete', [
                'passcode' => '8080', 'workflow_version' => $record->workflow_version,
            ])->assertConflict();
            $this->assertNotSoftDeleted($record);
        }
    }

    public function test_linked_soa_uses_the_saved_account_amount_and_requires_it_to_be_positive(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']));
        $storeId = $this->postJson('/directory/stores', ['name' => 'BW Makati', 'ownership_type' => 'corporate_owned', 'is_active' => true])
            ->assertCreated()->json('record.id');
        $supplierId = $this->postJson('/directory/suppliers', ['name' => 'Internet Provider', 'is_active' => true])
            ->assertCreated()->json('record.id');
        $accountId = $this->postJson('/directory/accounts', [
            'store_id' => $storeId, 'supplier_id' => $supplierId, 'module' => 'internet-soa',
            'billing_cycle_months' => 1, 'is_active' => true,
        ])->assertCreated()->json('record.id');

        $payload = $this->payload() + ['billing_account_id' => $accountId, 'store_id' => $storeId];
        $this->postJson('/internet-soa/records', $payload)->assertUnprocessable()->assertJsonValidationErrors('amount');
        $account = StoreBillingAccount::findOrFail($accountId);
        $account->update(['amount' => '0.00']);
        $this->postJson('/internet-soa/records', $payload)->assertUnprocessable()->assertJsonValidationErrors('amount');
        $this->assertDatabaseCount('internet_soas', 0);
        $this->assertSame([], Storage::disk('local')->allFiles());

        $account->update(['amount' => '1299.50']);
        $this->postJson('/internet-soa/records', $payload + ['billing_period' => '2026-12'])->assertCreated();
        unset($payload['amount']);
        $this->postJson('/internet-soa/records', $payload + ['billing_period' => '2027-01'])->assertCreated();
        $this->assertSame(['1299.50', '1299.50'], InternetSoa::orderBy('id')->get()->pluck('amount')->all());
    }

    public function test_purchase_request_is_uploaded_and_available_from_the_internet_soa_details(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']));
        $this->postJson('/internet-soa/records', array_replace($this->payload(), ['purchase_request' => UploadedFile::fake()->create('invalid.txt', 1, 'text/plain')]))->assertUnprocessable()->assertJsonValidationErrors('purchase_request');
        $this->assertSame([], Storage::disk('local')->allFiles());

        $this->postJson('/internet-soa/records', $this->payload())->assertCreated();
        $record = InternetSoa::firstOrFail();
        Storage::disk('local')->assertExists($record->purchase_request_path);
        $url = route('internet-soa.purchase-request', $record);

        $this->actingAs(User::factory()->create(['role' => 'accounting']))
            ->getJson(route('internet-soa.details', $record))->assertOk()
            ->assertJsonPath('record.purchase_request_name', 'purchase-request.pdf')
            ->assertJsonPath('record.purchase_request_url', $url)
            ->assertJsonMissingPath('record.purchase_request_path');
        $this->get($url)->assertOk()->assertDownload('purchase-request.pdf');
    }

    public function test_request_can_be_saved_without_attachments_and_receive_its_statement_later(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']));
        $payload = $this->payload();
        unset($payload['soa'], $payload['purchase_request']);

        $this->postJson('/internet-soa/records', $payload)->assertCreated()->assertJsonPath('status', 'awaiting_soa');
        $record = InternetSoa::firstOrFail();
        $this->assertNull($record->attachment_path);
        $this->assertNull($record->purchase_request_path);
        $this->assertSame([], Storage::disk('local')->allFiles());
        $this->getJson('/internet-soa/records?status=awaiting_soa')->assertJsonPath('data.0.id', $record->id);

        $this->postJson(route('internet-soa.statement', $record), [
            'amount' => $record->amount,
            'soa' => UploadedFile::fake()->create('internet-soa.pdf', 20, 'application/pdf'),
        ])->assertOk();
        $this->assertSame('awaiting_voucher', $record->fresh()->status);
        $this->get(route('internet-soa.attachment', $record))->assertOk()->assertDownload('internet-soa.pdf');
    }

    public function test_batch_saves_different_stores_and_blocks_reuse_in_the_same_billing_month(): void
    {
        $this->travelTo(\Carbon\CarbonImmutable::parse('2026-12-15 09:00', 'Asia/Manila'));
        $this->actingAs(User::factory()->create(['role' => 'admin']));
        $supplierId = $this->postJson('/directory/suppliers', ['name' => 'Internet Provider', 'is_active' => true])->json('record.id');
        $entries = [];
        foreach (['BW Makati', 'BW Pasig', 'BW Quezon City'] as $name) {
            $storeId = $this->postJson('/directory/stores', ['name' => $name, 'ownership_type' => 'corporate_owned', 'is_active' => true])
                ->assertCreated()->json('record.id');
            $accountId = $this->postJson('/directory/accounts', [
                'store_id' => $storeId, 'supplier_id' => $supplierId, 'module' => 'internet-soa',
                'account_number' => (string) $storeId, 'amount' => '1299.50', 'billing_cycle_months' => 1, 'is_active' => true,
            ])->assertCreated()->json('record.id');
            $entries[] = ['store_id' => $storeId, 'billing_account_id' => $accountId, 'due_date' => '2027-01-15'];
        }

        $url = '/internet-soa/records/batch';
        $period = ['billing_period' => '2026-11', 'purchase_request_number' => '9'];
        [$first, $second, $third] = $entries;
        $pastPeriod = ['billing_period' => '2025-12', 'purchase_request_number' => '9', 'entries' => [$first]];
        $this->postJson($url, $pastPeriod)->assertUnprocessable()->assertJsonValidationErrors('billing_period');
        $this->getJson('/internet-soa/records/availability?billing_period=2025-12')
            ->assertUnprocessable()->assertJsonValidationErrors('billing_period');
        $this->postJson($url, ['billing_period' => '2026-12', 'entries' => [$first]])
            ->assertUnprocessable()->assertJsonValidationErrors('purchase_request_number');
        foreach (['PR-9', '123456789'] as $invalidNumber) {
            $this->postJson($url, array_replace($period, ['purchase_request_number' => $invalidNumber, 'entries' => [$first]]))
                ->assertUnprocessable()->assertJsonValidationErrors('purchase_request_number');
        }
        $this->postJson($url, $period + ['entries' => [$first, $first]])->assertUnprocessable()
            ->assertJsonValidationErrors(['entries.1.store_id', 'entries.1.billing_account_id']);
        $this->postJson($url, $period + ['entries' => [$first + ['has_soa' => '1']]])->assertUnprocessable()
            ->assertJsonValidationErrors('entries.0.soa');
        $this->postJson($url, $period + ['entries' => [$first], 'has_purchase_request' => '1'])
            ->assertUnprocessable()->assertJsonValidationErrors('purchase_request');

        $this->postJson($url, $period + [
            'purchase_request' => UploadedFile::fake()->create('shared-pr.pdf', 20, 'application/pdf'),
            'entries' => [$first + ['soa' => UploadedFile::fake()->create('first.pdf', 20, 'application/pdf')], $second],
        ])->assertCreated()->assertJsonPath('status', 'all');
        $this->assertDatabaseHas('internet_soas', ['billing_account_id' => $first['billing_account_id'], 'status' => 'awaiting_voucher', 'amount' => '1299.50', 'purchase_request_number' => '00000009']);
        $this->assertDatabaseHas('internet_soas', ['billing_account_id' => $second['billing_account_id'], 'status' => 'awaiting_soa', 'purchase_request_number' => '00000009']);
        $this->getJson(route('internet-soa.details', InternetSoa::where('billing_account_id', $first['billing_account_id'])->firstOrFail()))
            ->assertOk()->assertJsonPath('record.purchase_request_number', '00000009');
        $savedRequests = InternetSoa::where('billing_period', $period['billing_period'])->get();
        $sharedPath = $savedRequests->first()->purchase_request_path;
        $this->assertSame([$sharedPath], Storage::disk('local')->allFiles('internet-purchase-requests'));
        foreach ($savedRequests as $record) {
            $this->assertSame($sharedPath, $record->purchase_request_path);
            $this->get(route('internet-soa.purchase-request', $record))->assertOk()->assertDownload('shared-pr.pdf');
        }

        $this->getJson('/internet-soa/records/availability?billing_period=2026-11')->assertOk()
            ->assertJsonPath('store_ids', [$first['store_id'], $second['store_id']])
            ->assertJsonPath('billing_account_ids', [$first['billing_account_id'], $second['billing_account_id']]);
        $storedFiles = Storage::disk('local')->allFiles();
        $this->postJson($url, $period + [
            'purchase_request' => UploadedFile::fake()->create('retry-pr.pdf', 20, 'application/pdf'),
            'entries' => [$third + ['soa' => UploadedFile::fake()->create('third.pdf', 20, 'application/pdf')], $first],
        ])->assertUnprocessable()->assertJsonValidationErrors('entries.1.store_id');
        $this->assertDatabaseCount('internet_soas', 2);
        $this->assertSame($storedFiles, Storage::disk('local')->allFiles());

        $this->getJson('/internet-soa/records/availability?billing_period=2027-01')->assertOk()->assertJsonPath('store_ids', []);
        $this->postJson($url, ['billing_period' => '2027-01', 'purchase_request_number' => '00000008', 'entries' => [$first]])->assertCreated()->assertJsonPath('status', 'awaiting_soa');
        $this->assertDatabaseCount('internet_soas', 3);
    }

    public function test_batch_attachment_updates_pending_requests_for_the_same_month_atomically(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($admin);
        $payload = collect($this->payload())->except(['soa', 'purchase_request'])->all();
        foreach (['Makati' => '2026-12', 'Pasig' => null, 'Cebu' => '2027-01'] as $store => $period) {
            $this->postJson('/internet-soa/records', array_replace($payload, [
                'store_name' => $store, 'billing_period' => $period,
            ]))->assertCreated();
        }
        [$first, $second, $otherMonth] = InternetSoa::orderBy('id')->get();
        $url = "/internet-soa/records/{$first->id}/statement-batch";
        $this->getJson($url)->assertOk()->assertJsonPath('period', '2026-12')
            ->assertJsonCount(2, 'records')->assertJsonPath('records.1.id', $second->id);
        $entry = fn ($record, $version) => [
            'id' => $record->id,
            'workflow_version' => $version,
            'amount' => '1700.00',
            'soa' => UploadedFile::fake()->create("$record->store_name.pdf", 20, 'application/pdf'),
        ];

        $this->actingAs(User::factory()->create(['role' => 'accounting']))->getJson($url)->assertForbidden();
        $this->postJson($url, ['entries' => [$entry($first, 1)]])->assertForbidden();
        $this->actingAs($admin)->postJson($url, ['entries' => [$entry($first, 1), $entry($otherMonth, 1)]])->assertConflict();
        $this->postJson($url, ['entries' => [$entry($first, 1), $entry($second, 2)]])->assertConflict();
        $this->assertSame('awaiting_soa', $first->fresh()->status);
        $this->assertSame([], Storage::disk('local')->allFiles());

        $this->postJson($url, ['entries' => [$entry($first, 1), $entry($second, 1)]])->assertOk();
        foreach ([$first, $second] as $record) {
            $updated = $record->fresh();
            $this->assertSame('awaiting_voucher', $updated->status);
            $this->assertSame('1700.00', $updated->amount);
            $this->assertSame(2, $updated->workflow_version);
            $this->get(route('internet-soa.attachment', $record))->assertDownload("$record->store_name.pdf");
        }
        $this->assertSame('awaiting_soa', $otherMonth->fresh()->status);
        $this->getJson($url)->assertConflict();
    }

    public function test_admin_can_edit_pending_soa_details_and_replace_the_statement(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($admin)->postJson('/internet-soa/records', $this->payload())->assertCreated();
        $record = InternetSoa::firstOrFail();
        $url = "/internet-soa/records/{$record->id}/edit";
        $payload = [
            'workflow_version' => 1, 'due_date' => '2026-12-16', 'amount' => '1900.00',
            'purchase_request_number' => '44',
            'soa' => UploadedFile::fake()->create('replacement.pdf', 20, 'application/pdf'),
        ];
        $this->actingAs(User::factory()->create(['role' => 'accounting']))->postJson($url, $payload)->assertForbidden();
        $this->actingAs($admin)->postJson($url, array_replace($payload, ['workflow_version' => 2]))->assertConflict();
        $this->getJson('/internet-soa/records')->assertJsonPath('data.0.can_edit', true);
        $this->postJson($url, $payload)->assertOk();

        $updated = $record->fresh();
        $this->assertSame(2, $updated->workflow_version);
        $this->assertSame('00000044', $updated->purchase_request_number);
        $this->assertSame('1900.00', $updated->amount);
        $this->assertSame('2026-12-16', $updated->due_date->toDateString());
        $this->assertSame($record->purchase_request_path, $updated->purchase_request_path);
        Storage::disk('local')->assertExists($record->attachment_path);
        $this->get(route('internet-soa.attachment', $record))->assertDownload('replacement.pdf');

        $updated->forceFill(['status' => 'vouchered'])->save();
        $this->postJson($url, array_replace($payload, ['workflow_version' => 2]))->assertConflict();
        $this->getJson('/internet-soa/records')->assertJsonPath('data.0.can_edit', false);
    }

    public function test_invalid_billing_details_and_attachments_are_rejected(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']));
        $this->postJson('/internet-soa/records', [])->assertUnprocessable()->assertJsonValidationErrors(['store_name', 'amount', 'due_date']);
        foreach (['0', '-1', '1.234', '10000000000'] as $amount) {
            $this->post('/internet-soa/records', array_replace($this->payload(), ['amount' => $amount]), ['Accept' => 'application/json'])
                ->assertUnprocessable()->assertJsonValidationErrors('amount');
        }
        foreach ([UploadedFile::fake()->create('file.txt', 1, 'text/plain'), UploadedFile::fake()->create('large.pdf', 10241, 'application/pdf')] as $file) {
            $this->post('/internet-soa/records', array_replace($this->payload(), ['soa' => $file]), ['Accept' => 'application/json'])
                ->assertUnprocessable()->assertJsonValidationErrors('soa');
        }
        $this->post('/internet-soa/records', array_replace($this->payload(), ['store_name' => ' ', 'due_date' => '2026-02-30']), ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors(['store_name', 'due_date']);
        foreach (['23134-12-15', '0999-12-15'] as $date) {
            $this->postJson('/internet-soa/records', array_replace($this->payload(), ['due_date' => $date]))
                ->assertUnprocessable()->assertJsonValidationErrors('due_date');
        }
        $this->assertDatabaseCount('internet_soas', 0);
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    public function test_records_are_searchable_and_paginated_by_due_date(): void
    {
        $this->actingAs($admin = User::factory()->create(['role' => 'admin']));
        foreach (range(17, 1) as $day) {
            $record = new InternetSoa(['store_name' => 'Store '.$day, 'amount' => '1500.00', 'due_date' => sprintf('2026-12-%02d', $day)]);
            $record->attachment_path = 'internet-soas/example.pdf';
            $record->attachment_name = 'example.pdf';
            $record->created_by = $admin->id;
            $record->save();
        }
        $this->getJson('/internet-soa/records')->assertOk()->assertJsonCount(15, 'data')->assertJsonPath('data.0.store_name', 'Store 1');
        $this->getJson('/internet-soa/records?page=2')->assertOk()->assertJsonCount(2, 'data');
        $this->getJson('/internet-soa/records?search=Store%2017')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.store_name', 'Store 17');
    }
}
