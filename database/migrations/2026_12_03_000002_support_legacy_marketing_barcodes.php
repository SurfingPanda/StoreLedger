<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('marketing_barcodes', function (Blueprint $table) {
            $table->string('registered_product_id', 100)->nullable()->unique();
            $table->dropUnique(['product_id']);
            $table->dropForeign(['created_by']);
        });

        Schema::table('marketing_barcodes', function (Blueprint $table) {
            $table->foreignId('created_by')->nullable()->change();
            $table->index('product_id');
            $table->foreign('created_by')->references('id')->on('users');
        });

        DB::table('marketing_barcodes')->update(['registered_product_id' => DB::raw('product_id')]);
        DB::table('marketing_barcodes')->where('category', 'series')->update(['category' => 'other']);
    }

    public function down(): void
    {
        $hasLegacy = DB::table('marketing_barcodes')->whereNull('created_by')->exists();
        if ($hasLegacy) {
            throw new LogicException('This migration cannot be reverted while imported barcodes are present.');
        }

        Schema::table('marketing_barcodes', function (Blueprint $table) {
            $table->unique('product_id');
            $table->dropIndex(['product_id']);
            $table->dropUnique(['registered_product_id']);
            $table->dropColumn('registered_product_id');
            $table->dropForeign(['created_by']);
        });

        Schema::table('marketing_barcodes', function (Blueprint $table) {
            $table->foreignId('created_by')->change();
            $table->foreign('created_by')->references('id')->on('users');
        });

        DB::table('marketing_barcodes')->where('category', 'other')->update(['category' => 'series']);
    }
};
