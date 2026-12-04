<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('marketing_barcodes', function (Blueprint $table) {
            $table->id();
            $table->string('barcode_value', 100)->unique();
            $table->string('product_id', 100)->unique();
            $table->string('label')->nullable();
            $table->string('category', 16)->index();
            $table->foreignId('created_by')->constrained('users');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('marketing_barcodes');
    }
};
