<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('marketing_memos', function (Blueprint $table) {
            $table->string('recipient')->change();
            $table->string('subject')->change();
            $table->string('memo_number', 80)->nullable()->unique();
            $table->string('sender')->default('Marketing Communications Group');
            $table->date('issue_date')->nullable()->index();
            $table->unsignedTinyInteger('month_code')->nullable();
            $table->unsignedInteger('page_number')->nullable();
            $table->string('status', 16)->default('draft');
            $table->text('product_table')->nullable();
            $table->json('activity_sections')->nullable();
        });

        DB::table('marketing_memos')->select('id', 'created_at')->whereNull('memo_number')
            ->chunkById(200, function ($memos) {
                foreach ($memos as $memo) {
                    $date = $memo->created_at ? substr($memo->created_at, 0, 10) : today()->toDateString();
                    DB::table('marketing_memos')->where('id', $memo->id)->update([
                        'memo_number' => 'MEMO-LEGACY-'.$memo->id,
                        'issue_date' => $date,
                        'month_code' => (int) substr($date, 5, 2),
                    ]);
                }
            });

        Schema::table('marketing_memos', function (Blueprint $table) {
            $table->string('memo_number', 80)->change();
            $table->date('issue_date')->change();
            $table->unsignedTinyInteger('month_code')->change();
        });
    }

    public function down(): void
    {
        Schema::table('marketing_memos', function (Blueprint $table) {
            $table->dropUnique(['memo_number']);
            $table->dropIndex(['issue_date']);
            $table->dropColumn(['memo_number', 'sender', 'issue_date', 'month_code', 'page_number', 'status', 'product_table', 'activity_sections']);
        });
    }
};
