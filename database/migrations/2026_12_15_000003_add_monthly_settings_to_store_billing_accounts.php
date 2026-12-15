<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // MySQL can retain individual schema changes when a migration is interrupted.
        $missing = array_diff([
            'due_day', 'automatic_creation_day', 'next_automatic_creation', 'automatic_created_by',
        ], Schema::getColumnListing('store_billing_accounts'));

        if ($missing) {
            Schema::table('store_billing_accounts', function (Blueprint $table) use ($missing) {
                foreach ($missing as $column) {
                    match ($column) {
                        'due_day', 'automatic_creation_day' => $table->unsignedTinyInteger($column)->nullable(),
                        'next_automatic_creation' => $table->date($column)->nullable(),
                        'automatic_created_by' => $table->foreignId($column)->nullable(),
                    };
                }
            });
        }

        $hasIndex = Schema::hasIndex('store_billing_accounts', 'store_billing_accounts_next_automatic_creation_index');
        $hasForeignKey = collect(Schema::getForeignKeys('store_billing_accounts'))
            ->contains(fn (array $key) => $key['columns'] === ['automatic_created_by']);
        if ($hasIndex && $hasForeignKey) {
            return;
        }

        Schema::table('store_billing_accounts', function (Blueprint $table) use ($hasIndex, $hasForeignKey) {
            if (!$hasIndex) {
                $table->index('next_automatic_creation');
            }
            if (!$hasForeignKey) {
                $table->foreign('automatic_created_by')->references('id')->on('users')->restrictOnDelete();
            }
        });
    }

    public function down(): void
    {
        Schema::table('store_billing_accounts', function (Blueprint $table) {
            $table->dropConstrainedForeignId('automatic_created_by');
            $table->dropIndex(['next_automatic_creation']);
            $table->dropColumn(['due_day', 'automatic_creation_day', 'next_automatic_creation']);
        });
    }
};
