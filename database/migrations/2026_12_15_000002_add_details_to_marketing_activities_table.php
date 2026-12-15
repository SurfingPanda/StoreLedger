<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('marketing_activities', function (Blueprint $table) {
            $table->string('activity_type', 40)->nullable();
            $table->time('starts_at')->nullable();
            $table->time('ends_at')->nullable();
            $table->string('location', 160)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('marketing_activities', function (Blueprint $table) {
            $table->dropColumn(['activity_type', 'starts_at', 'ends_at', 'location']);
        });
    }
};
