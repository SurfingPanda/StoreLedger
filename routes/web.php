<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\PosRenewalController;
use App\Http\Controllers\NotificationSettingsController;
use App\Http\Controllers\InternetSoaController;
use App\Http\Controllers\BillingSoaController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\UserManagementController;
use App\Http\Controllers\MarketingActivityController;
use App\Http\Controllers\MarketingDocumentController;
use App\Http\Controllers\MarketingMemoController;
use App\Http\Controllers\DirectoryController;
use App\Http\Controllers\AutomationHealthController;
use App\Http\Controllers\SecurityAuditController;
use App\Http\Controllers\ProfileController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/', fn (Request $request, AuthController $auth) => $auth->page($request, 'landing'))->name('home');

Route::middleware('guest')->group(function () {
    Route::get('/login', fn (Request $request, AuthController $auth) => $auth->page($request))->name('login');
    Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:20,1');
    Route::get('/forgot-password', fn (Request $request, AuthController $auth) => $auth->page($request, 'forgot-password'))->name('password.request');
    Route::post('/forgot-password', [AuthController::class, 'sendResetLink'])->middleware('throttle:5,1')->name('password.email');
    Route::get('/reset-password/{token}', fn (Request $request, AuthController $auth) => $auth->page($request, 'reset-password'))->name('password.reset');
    Route::post('/reset-password', [AuthController::class, 'resetPassword'])->middleware('throttle:5,1')->name('password.update');
});

Route::middleware(['auth', 'active'])->group(function () {
    Route::post('/logout', [AuthController::class, 'logout'])->name('logout');
    Route::get('/settings', fn (Request $request, AuthController $auth) => $auth->page($request, 'settings'))->name('settings');
    Route::get('/settings/profile', [ProfileController::class, 'show'])->name('settings.profile');
    Route::post('/settings/profile', [ProfileController::class, 'update'])->middleware('throttle:10,1')->name('settings.profile.update');
    Route::post('/settings/password', [ProfileController::class, 'password'])->middleware('throttle:5,1')->name('settings.password.update');
});

Route::middleware(['auth', 'active', 'workspace:marketing'])->group(function () {
    Route::get('/marketing', [MarketingDocumentController::class, 'dashboard'])->name('marketing.workspace');
    Route::get('/marketing/calendar', [MarketingActivityController::class, 'index'])->name('marketing.calendar');
    Route::post('/marketing/calendar/activities', [MarketingActivityController::class, 'store'])->name('marketing.activities.store');
    Route::put('/marketing/calendar/activities/{activity}', [MarketingActivityController::class, 'update'])->whereNumber('activity')->name('marketing.activities.update');
    Route::delete('/marketing/calendar/activities/{activity}', [MarketingActivityController::class, 'destroy'])->whereNumber('activity')->name('marketing.activities.destroy');
    Route::get('/marketing/documents/new', [MarketingDocumentController::class, 'create'])->name('marketing.memo.create');
    Route::post('/marketing/documents', [MarketingDocumentController::class, 'store'])->name('marketing.documents.store');
    Route::post('/marketing/documents/{document}', [MarketingDocumentController::class, 'update'])->whereNumber('document')->name('marketing.documents.update');
    Route::post('/marketing/documents/{document}/rename', [MarketingDocumentController::class, 'rename'])->whereNumber('document')->name('marketing.documents.rename');
    Route::post('/marketing/documents/{document}/duplicate', [MarketingDocumentController::class, 'duplicate'])->whereNumber('document')->name('marketing.documents.duplicate');
    Route::post('/marketing/documents/{document}/publish', [MarketingDocumentController::class, 'publish'])->whereNumber('document')->name('marketing.documents.publish');
    Route::post('/marketing/documents/{document}/details', [MarketingDocumentController::class, 'updateDetails'])->whereNumber('document')->name('marketing.documents.details');
    Route::post('/marketing/documents/pdf', [MarketingDocumentController::class, 'pdf'])->name('marketing.documents.pdf');

    Route::get('/marketing/barcodes', [MarketingBarcodeController::class, 'index'])->name('marketing.barcodes');
    Route::get('/marketing/barcodes/records', [MarketingBarcodeController::class, 'records'])->name('marketing.barcodes.records');
    Route::post('/marketing/barcodes/availability', [MarketingBarcodeController::class, 'availability'])->name('marketing.barcodes.availability');
    Route::post('/marketing/barcodes/products', [MarketingBarcodeController::class, 'storeProducts'])->name('marketing.barcodes.products');
    Route::get('/marketing/barcodes/print', [MarketingBarcodeController::class, 'print'])->name('marketing.barcodes.print');
    Route::get('/marketing/barcodes/download', [MarketingBarcodeController::class, 'download'])->name('marketing.barcodes.download');
    Route::get('/marketing/memos', [MarketingMemoController::class, 'index'])->name('marketing.memos');
    Route::get('/marketing/memos/new', [MarketingMemoController::class, 'create'])->name('marketing.memos.create');
    Route::post('/marketing/memos', [MarketingMemoController::class, 'store'])->name('marketing.memos.store');
    Route::post('/marketing/memos/preview/{memo?}', [MarketingMemoController::class, 'preview'])->whereNumber('memo')->name('marketing.memos.preview');
    Route::get('/marketing/memos/{memo}', [MarketingMemoController::class, 'show'])->whereNumber('memo')->name('marketing.memos.show');
    Route::get('/marketing/memos/{memo}/edit', [MarketingMemoController::class, 'edit'])->whereNumber('memo')->name('marketing.memos.edit');
    Route::put('/marketing/memos/{memo}', [MarketingMemoController::class, 'update'])->whereNumber('memo')->name('marketing.memos.update');
    Route::get('/marketing/memos/{memo}/pdf', [MarketingMemoController::class, 'pdf'])->whereNumber('memo')->name('marketing.memos.pdf');
});

Route::middleware(['auth', 'active', 'workspace:operations'])->group(function () {
    Route::get('/notifications', [\App\Http\Controllers\InboxController::class, 'index'])->name('notifications');
    Route::post('/notifications/read-all', [\App\Http\Controllers\InboxController::class, 'readAll']);
    Route::post('/notifications/{notification}/read', [\App\Http\Controllers\InboxController::class, 'read'])->whereNumber('notification');
    Route::get('/request-revisions/{revision}/attachment/{side}', function (Request $request, \App\Models\RequestRevision $revision, string $side) {
        abort_unless(in_array($side, ['before', 'after'], true), 404);
        $snapshot = $revision->{$side};
        abort_unless(!empty($snapshot['attachment_path']) && \Illuminate\Support\Facades\Storage::disk('local')->exists($snapshot['attachment_path']), 404);
        return \App\Services\PrivateAttachments::respond($request, $snapshot['attachment_path'], $snapshot['attachment_name']);
    })->name('request-revisions.attachment');
    Route::get('/security-audit', function (Request $request, AuthController $auth) {
        abort_unless($request->user()->role === 'admin', 403);
        return response($auth->page($request, 'security-audit'))->header('Cache-Control', 'private, no-store');
    })->name('security-audit');
    Route::get('/security-audit/records', [SecurityAuditController::class, 'index'])->name('security-audit.records');
    Route::get('/automation-health', function (Request $request, AuthController $auth) {
        abort_unless($request->user()->role === 'admin', 403);
        return $auth->page($request, 'automation-health');
    })->name('automation-health');
    Route::get('/automation-health/records', [AutomationHealthController::class, 'index'])->name('automation-health.records');
    Route::post('/automation-health/emails/{delivery}/retry', [AutomationHealthController::class, 'retry'])->whereNumber('delivery');
    Route::get('/directory', fn (Request $request, AuthController $auth) => $auth->page($request, 'directory'))->name('directory');
    Route::get('/directory/records', [DirectoryController::class, 'index'])->name('directory.records');
    Route::post('/directory/{kind}/{id?}', [DirectoryController::class, 'save'])->whereIn('kind', ['stores', 'suppliers', 'accounts'])->whereNumber('id');

    Route::get('/users', function (Request $request, AuthController $auth) {
        abort_unless($request->user()->role === 'admin', 403);
        return $auth->page($request, 'users', ['marketingStarterPassword' => UserManagementController::MARKETING_STARTER_PASSWORD]);
    })->name('users');
    Route::get('/users/records', [UserManagementController::class, 'index'])->name('users.records');
    Route::post('/users/records', [UserManagementController::class, 'store']);
    Route::post('/users/records/{user}', [UserManagementController::class, 'update']);
    Route::post('/users/records/{user}/status', [UserManagementController::class, 'status']);
    Route::post('/users/records/{user}/password', [UserManagementController::class, 'password']);
    foreach (['electricity', 'rental', 'water'] as $module) {
        Route::get('/'.$module, fn (Request $request, AuthController $auth) => $auth->page($request, $module))->name($module);
        Route::get('/'.$module.'/records', [BillingSoaController::class, 'index'])->defaults('module', $module)->name($module.'.records');
        Route::post('/'.$module.'/records', [BillingSoaController::class, 'store'])->defaults('module', $module);
        Route::get('/'.$module.'/records/{billingSoa}', function (Request $request, AuthController $auth, \App\Models\BillingSoa $billingSoa) use ($module) {
            abort_unless($billingSoa->module === $module, 404);
            return $auth->page($request, $module.'-voucher');
        })->defaults('module', $module)->name($module.'.detail');
        Route::get('/'.$module.'/records/{billingSoa}/details', [BillingSoaController::class, 'details'])->defaults('module', $module)->name($module.'.details');
        Route::post('/'.$module.'/records/{billingSoa}/comments', [BillingSoaController::class, 'comment'])->defaults('module', $module)->name($module.'.comments');
        Route::get('/'.$module.'/records/{billingSoa}/comments/{commentId}/attachment', [BillingSoaController::class, 'commentAttachment'])->whereNumber('commentId')->defaults('module', $module)->name($module.'.comment-attachment');
        Route::post('/'.$module.'/records/{billingSoa}/duplicate-cancel', [BillingSoaController::class, 'cancelDuplicate'])->defaults('module', $module);
        Route::post('/'.$module.'/records/{billingSoa}/return', [BillingSoaController::class, 'returnRequest'])->defaults('module', $module);
        Route::post('/'.$module.'/records/{billingSoa}/resubmit', [BillingSoaController::class, 'resubmit'])->defaults('module', $module);
        Route::post('/'.$module.'/records/{billingSoa}/reopen', [BillingSoaController::class, 'reopen'])->defaults('module', $module);
        Route::post('/'.$module.'/records/{billingSoa}/billing-metadata', [BillingSoaController::class, 'billingMetadata'])->defaults('module', $module);
        Route::post('/'.$module.'/records/{billingSoa}/recurrence', [BillingSoaController::class, 'recurrence'])->defaults('module', $module)->name($module.'.recurrence');
        Route::post('/'.$module.'/records/{billingSoa}/statement', [BillingSoaController::class, 'statement'])->defaults('module', $module)->name($module.'.statement');
        Route::post('/'.$module.'/records/{billingSoa}/voucher', [BillingSoaController::class, 'voucherAction'])->defaults('module', $module)->name($module.'.voucher');
        Route::post('/'.$module.'/records/{billingSoa}/payment', [BillingSoaController::class, 'payment'])->defaults('module', $module)->name($module.'.payment');
        Route::get('/'.$module.'/records/{billingSoa}/payment-proof', [BillingSoaController::class, 'paymentProof'])->defaults('module', $module)->name($module.'.payment-proof');
        Route::get('/'.$module.'/{billingSoa}/attachment', [BillingSoaController::class, 'attachment'])->defaults('module', $module)->name($module.'.attachment');
    }
    Route::get('/internet-soa', fn (Request $request, AuthController $auth) => $auth->page($request, 'internet-soa'))->name('internet-soa');
    Route::get('/internet-soa/records', [InternetSoaController::class, 'index'])->name('internet-soa.records');
    Route::post('/internet-soa/records', [InternetSoaController::class, 'store']);
    Route::get('/internet-soa/records/availability', [InternetSoaController::class, 'availability']);
    Route::post('/internet-soa/records/batch', [InternetSoaController::class, 'storeBatch']);
    Route::get('/internet-soa/records/{internetSoa}', fn (Request $request, AuthController $auth, \App\Models\InternetSoa $internetSoa) => $auth->page($request, 'internet-voucher'))->name('internet-soa.detail');
    Route::get('/internet-soa/records/{internetSoa}/details', [InternetSoaController::class, 'details'])->name('internet-soa.details');
    Route::post('/internet-soa/records/{internetSoa}/edit', [InternetSoaController::class, 'update']);
    Route::post('/internet-soa/records/{internetSoa}/delete', [InternetSoaController::class, 'destroy'])->middleware('throttle:5,1,internet-soa-delete');
    Route::post('/internet-soa/records/{internetSoa}/comments', [InternetSoaController::class, 'comment'])->name('internet-soa.comments');
    Route::get('/internet-soa/records/{internetSoa}/comments/{commentId}/attachment', [InternetSoaController::class, 'commentAttachment'])->whereNumber('commentId')->name('internet-soa.comment-attachment');
    Route::post('/internet-soa/records/{internetSoa}/duplicate-cancel', [InternetSoaController::class, 'cancelDuplicate']);
    Route::post('/internet-soa/records/{internetSoa}/return', [InternetSoaController::class, 'returnRequest']);
    Route::post('/internet-soa/records/{internetSoa}/resubmit', [InternetSoaController::class, 'resubmit']);
    Route::post('/internet-soa/records/{internetSoa}/reopen', [InternetSoaController::class, 'reopen']);
    Route::post('/internet-soa/records/{internetSoa}/billing-metadata', [InternetSoaController::class, 'billingMetadata']);
    Route::post('/internet-soa/records/{internetSoa}/recurrence', [InternetSoaController::class, 'recurrence'])->name('internet-soa.recurrence');
    Route::post('/internet-soa/records/{internetSoa}/statement', [InternetSoaController::class, 'statement'])->name('internet-soa.statement');
    Route::get('/internet-soa/records/{internetSoa}/statement-batch', [InternetSoaController::class, 'statementCandidates']);
    Route::post('/internet-soa/records/{internetSoa}/statement-batch', [InternetSoaController::class, 'attachStatements']);
    Route::post('/internet-soa/records/{internetSoa}/voucher', [InternetSoaController::class, 'voucherAction'])->name('internet-soa.voucher');
    Route::post('/internet-soa/records/{internetSoa}/payment', [InternetSoaController::class, 'payment'])->name('internet-soa.payment');
    Route::get('/internet-soa/records/{internetSoa}/payment-proof', [InternetSoaController::class, 'paymentProof'])->name('internet-soa.payment-proof');
    Route::get('/internet-soa/{internetSoa}/attachment', [InternetSoaController::class, 'attachment'])->name('internet-soa.attachment');
    Route::get('/internet-soa/{internetSoa}/purchase-request', [InternetSoaController::class, 'purchaseRequest'])->name('internet-soa.purchase-request');
    Route::get('/settings/notifications', [NotificationSettingsController::class, 'index'])->name('settings.notifications');
    Route::post('/settings/notifications', [NotificationSettingsController::class, 'store']);
    Route::get('/utak-pos', fn (Request $request, AuthController $auth) => $auth->page($request, 'utak-pos'))->name('utak-pos');
    Route::get('/utak-pos/records', [PosRenewalController::class, 'index'])->name('utak-pos.records');
    Route::post('/utak-pos/records', [PosRenewalController::class, 'store'])->name('utak-pos.store');
    Route::get('/utak-pos/records/{posRenewal}', fn (Request $request, AuthController $auth, \App\Models\PosRenewal $posRenewal) => $auth->page($request, 'pos-voucher'))->name('utak-pos.detail');
    Route::get('/utak-pos/records/{posRenewal}/details', [PosRenewalController::class, 'details'])->name('utak-pos.details');
    Route::post('/utak-pos/records/{posRenewal}/comments', [PosRenewalController::class, 'comment'])->name('utak-pos.comments');
    Route::get('/utak-pos/records/{posRenewal}/comments/{commentId}/attachment', [PosRenewalController::class, 'commentAttachment'])->whereNumber('commentId')->name('utak-pos.comment-attachment');
    Route::post('/utak-pos/records/{posRenewal}/payment', [PosRenewalController::class, 'payment'])->name('utak-pos.payment');
    Route::get('/utak-pos/records/{posRenewal}/payment-proof', [PosRenewalController::class, 'paymentProof'])->name('utak-pos.payment-proof');
    Route::post('/utak-pos/records/{posRenewal}/duplicate-cancel', [PosRenewalController::class, 'cancelDuplicate']);
    Route::post('/utak-pos/records/{posRenewal}/return', [PosRenewalController::class, 'returnRequest']);
    Route::post('/utak-pos/records/{posRenewal}/resubmit', [PosRenewalController::class, 'resubmit']);
    Route::post('/utak-pos/records/{posRenewal}/reopen', [PosRenewalController::class, 'reopen']);
    Route::post('/utak-pos/records/{posRenewal}/billing-metadata', [PosRenewalController::class, 'billingMetadata']);
    Route::post('/utak-pos/records/{posRenewal}/recurrence', [PosRenewalController::class, 'recurrence'])->name('utak-pos.recurrence');
    Route::post('/utak-pos/records/{posRenewal}/voucher', [PosRenewalController::class, 'voucherAction'])->name('utak-pos.voucher');
    Route::get('/dashboard', fn (Request $request, AuthController $auth) => $auth->page($request, 'dashboard'))->name('dashboard');
    Route::get('/dashboard/records', [DashboardController::class, 'index'])->name('dashboard.records');
    Route::get('/dashboard/activity', [DashboardController::class, 'activity'])->name('dashboard.activity');
});
