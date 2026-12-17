<?php

namespace Tests\Feature;

use App\Models\MarketingBarcode;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class MarketingBarcodesTest extends TestCase
{
    use RefreshDatabase;

    public function test_generator_and_output_require_an_active_marketing_account(): void
    {
        $this->get('/marketing/barcodes')->assertRedirect('/login');
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($admin);
        $this->get('/marketing/barcodes')->assertForbidden();
        $this->getJson('/marketing/barcodes/records')->assertForbidden();
        $this->postJson('/marketing/barcodes/products')->assertForbidden();
        $this->postJson('/marketing/barcodes/availability')->assertForbidden();
        $this->get('/marketing/barcodes/download')->assertForbidden();
        $this->get('/marketing/barcodes/print?ids=1')->assertForbidden();

        $marketing = User::factory()->create(['role' => User::MARKETING_ROLE]);
        $this->actingAs($marketing)->withoutVite()->get('/marketing/barcodes')
            ->assertOk()->assertSee('jsbarcode.all.min.js')
            ->assertViewHas('appData', fn ($data) => $data['page'] === 'marketing-barcodes');
        $this->postJson('/marketing/barcodes/series')->assertNotFound();
    }

    public function test_marketing_generates_product_codes_and_duplicate_batches_roll_back(): void
    {
        $user = User::factory()->create(['role' => User::MARKETING_ROLE]);
        $this->actingAs($user);
        $product = ['category' => 'bw', 'barcode_value' => '4809011200123', 'product_id' => 'bw-001', 'label' => 'Ube cake'];
        $asset = ['category' => 'asset', 'barcode_value' => '5512109140123', 'product_id' => 'asset-001', 'label' => 'Display case'];

        $this->postJson('/marketing/barcodes/products', ['rows' => [$product, $asset]])
            ->assertCreated()->assertJsonPath('created', 2);
        $this->assertDatabaseHas('marketing_barcodes', [
            'barcode_value' => $product['barcode_value'], 'product_id' => 'BW-001', 'created_by' => $user->id,
        ]);

        $this->postJson('/marketing/barcodes/availability', [
            'codes' => [$product['barcode_value'], '4809011200999'], 'products' => ['bw-001', 'unused'],
        ])->assertOk()->assertExactJson(['codes' => [$product['barcode_value']], 'products' => ['BW-001']]);
        $this->getJson('/marketing/barcodes/records?sort=product-asc')->assertOk()->assertJsonPath('data.0.label', 'Display case');
        $this->getJson('/marketing/barcodes/records?sort=barcode-asc')->assertOk()->assertJsonPath('data.0.label', 'Ube cake');
        $this->getJson('/marketing/barcodes/records?sort=unknown')->assertUnprocessable();
        $newCode = array_replace($product, ['barcode_value' => '4809011200999', 'product_id' => 'bw-002']);
        $duplicate = array_replace($product, ['barcode_value' => '4809011200124']);
        $this->postJson('/marketing/barcodes/products', ['rows' => [$newCode, $duplicate]])
            ->assertUnprocessable()->assertJsonValidationErrors('rows.1.barcode_value');
        $this->assertDatabaseMissing('marketing_barcodes', ['barcode_value' => $newCode['barcode_value']]);
        $this->postJson('/marketing/barcodes/products', ['rows' => [array_replace($newCode, ['category' => 'asset'])]])
            ->assertUnprocessable()->assertJsonValidationErrors('rows.0.barcode_value');

        $this->actingAs(User::factory()->create(['role' => User::MARKETING_ROLE]))
            ->getJson('/marketing/barcodes/records?category=asset&q=case')
            ->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.barcode_value', $asset['barcode_value'])
            ->assertJsonPath('summary.barcodes', 2)->assertJsonPath('summary.categories', 2)->assertJsonPath('summary.products', 2)
            ->assertJsonMissingPath('data.0.created_by');
    }

    public function test_registry_sorts_by_creation_time_and_creator_and_keeps_unlinked_rows(): void
    {
        $author = User::factory()->create(['name' => 'Zoe', 'role' => User::MARKETING_ROLE]);
        $viewer = User::factory()->create(['name' => 'Ana', 'role' => User::MARKETING_ROLE]);
        $this->actingAs($viewer);
        $this->travelTo('2026-12-16 17:00:00');
        MarketingBarcode::create(['barcode_value' => '4809011200123', 'product_id' => 'BW-1', 'category' => 'bw', 'created_by' => $author->id]);
        $this->travelBack();
        $this->travelTo('2026-12-14 05:00:00');
        MarketingBarcode::create(['barcode_value' => '4809011200124', 'product_id' => 'BW-2', 'category' => 'bw', 'created_by' => $viewer->id]);
        $this->travelBack();
        $this->getJson('/marketing/barcodes/records?sort=date-desc')->assertOk()
            ->assertJsonPath('data.0.creator_name', 'Zoe')->assertJsonPath('data.0.created_at', '2026-12-16T17:00:00.000000Z')
            ->assertJsonMissingPath('data.0.created_by');
        $this->getJson('/marketing/barcodes/records?sort=creator-asc')->assertOk()->assertJsonPath('data.0.creator_name', 'Ana');
        MarketingBarcode::create(['barcode_value' => 'OLD-1', 'product_id' => 'OLD', 'category' => 'other']);
        $this->getJson('/marketing/barcodes/records?category=other')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonStructure(['data' => [['creator_name']]])->assertJsonPath('data.0.creator_name', null);
    }

    public function test_legacy_barcodes_can_share_a_product_and_keep_their_print_and_csv_values(): void
    {
        $this->actingAs(User::factory()->create(['role' => User::MARKETING_ROLE]));
        $product = ['product_id' => 'PROMO-7', 'label' => '=2+2', 'category' => 'other'];
        $barcode = MarketingBarcode::create($product + ['barcode_value' => 'PROMO-2026-0007', 'registered_product_id' => 'PROMO-7']);
        MarketingBarcode::create($product + ['barcode_value' => 'PROMO-2026-0008']);

        $this->getJson('/marketing/barcodes/records')->assertOk()
            ->assertJsonPath('summary.barcodes', 2)->assertJsonPath('summary.categories', 1)->assertJsonPath('summary.products', 1);
        $this->postJson('/marketing/barcodes/products', ['rows' => [array_replace($product, [
            'category' => 'bw', 'barcode_value' => '4809011200124',
        ])]])->assertUnprocessable()->assertJsonValidationErrors('rows.0.barcode_value');

        $this->get('/marketing/barcodes/print?ids='.$barcode->id)->assertOk()->assertSee('<svg', false)
            ->assertSee('PROMO-2026-0007')->assertDontSee('PROMO-2026-0008');
        $response = $this->get('/marketing/barcodes/download?ids='.$barcode->id);
        $response->assertOk()->assertDownload('barcodes.csv');
        $this->assertStringContainsString("PROMO-2026-0007,PROMO-7,'=2+2", $response->streamedContent());
        $this->assertStringNotContainsString('PROMO-2026-0008', $response->streamedContent());
    }
}
