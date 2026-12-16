<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class MarketingBarcodesTest extends TestCase
{
    use RefreshDatabase;

    public function test_barcode_generator_endpoints_are_unavailable_to_marketing_users(): void
    {
        $this->actingAs(User::factory()->create(['role' => User::MARKETING_ROLE]));

        $this->get('/marketing/barcodes')->assertNotFound();
        $this->getJson('/marketing/barcodes/records')->assertNotFound();
        $this->postJson('/marketing/barcodes/products')->assertNotFound();
        $this->get('/marketing/barcodes/print?ids=1')->assertNotFound();
        $this->get('/marketing/barcodes/download?ids=1')->assertNotFound();
    }
}
