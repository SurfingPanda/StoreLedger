<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password as PasswordRule;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;

class AuthController extends Controller
{
    public function page(Request $request, string $page = 'login', array $pageData = []): View
    {
        return view('app', ['appData' => $this->appData($request, $page) + $pageData]);
    }

    public function appData(Request $request, string $page): array
    {
        return [
            'page' => $page,
            'loggedIn' => $request->user() && $request->session()->pull('logged_in', false),
            'loggedOut' => $page === 'login' && $request->session()->pull('logged_out', false),
            'renewalId' => $request->route('posRenewal')?->id ?? $request->route('internetSoa')?->id ?? $request->route('billingSoa')?->id,
            'assets' => [
                'mascot' => asset('images/Full Moymoy 2.png'),
                'logo' => asset('images/logo.png'),
                'memoLogo' => $page === 'marketing-document-create' ? 'data:image/png;base64,'.base64_encode(file_get_contents(public_path('marketing-dr-logo.png'))) : '',
                'directoryModalSheet' => asset('front_end_image/Billing Modal UI Asset Sheet.png'),
                'directoryDashboardSheet' => asset('front_end_image/Stores & Suppliers UI Asset Sheet.png'),
                'directoryStorefront' => asset('front_end_image/eljin_bw_storefront_logo.png'),
                'usersAccessIllustration' => asset('front_end_image/users-access-shield.png'),
                'rentalIllustration' => asset('front_end_image/Financial Rental SOA Illustration.png'),
                'electricityIllustration' => asset('front_end_image/Smart Energy Checklist Banner.png'),
                'waterIllustration' => asset('front_end_image/Water SOA Faucet and Meter Waves.png'),
                'posIllustration' => asset('front_end_image/UTAK POS Tech Banner.png'),
                'internetIllustration' => asset('front_end_image/Connected Finance_ Wi‑Fi, SOA, and Digital Networking.png'),
            ],
            'email' => $page === 'reset-password' ? (string) $request->query('email', '') : '',
            'token' => $page === 'reset-password' ? (string) $request->route('token') : '',
            'user' => $request->user()?->only('name', 'email', 'role'),
            'canCreateDirectoryEntries' => $page === 'directory' && $request->user()?->canCreateDirectoryEntries(),
            'urls' => [
                'home' => route('home'),
                'login' => route('login'),
                'logout' => route('logout'),
                'marketingDashboard' => route('marketing.workspace'),
                'marketingCalendar' => route('marketing.calendar'),
                'marketingActivities' => route('marketing.activities.store'),
                'marketingBarcodes' => route('marketing.barcodes'),
                'marketingCreate' => route('marketing.memo.create', ['fresh' => 1]),
                'marketingSave' => route('marketing.documents.store'),
                'marketingPdf' => route('marketing.documents.pdf'),
                'forgotPassword' => route('password.request'),
                'sendResetLink' => route('password.email'),
                'resetPassword' => route('password.update'),
                'dashboard' => route('dashboard'),
                'dashboardRecords' => route('dashboard.records'),
                'dashboardActivity' => route('dashboard.activity'),
                'inbox' => route('notifications'),
                'pos' => route('utak-pos'),
                'posRecords' => route('utak-pos.records'),
                'internetSoa' => route('internet-soa'),
                'internetSoaRecords' => route('internet-soa.records'),
                'electricity' => route('electricity'),
                'electricityRecords' => route('electricity.records'),
                'rental' => route('rental'),
                'rentalRecords' => route('rental.records'),
                'water' => route('water'),
                'waterRecords' => route('water.records'),
                'settings' => route('settings'),
                'notificationSettings' => route('settings.notifications'),
                'users' => route('users'),
                'userRecords' => route('users.records'),
                'directory' => route('directory'),
                'directoryRecords' => route('directory.records'),
                'automationHealth' => route('automation-health'),
                'automationHealthRecords' => route('automation-health.records'),
                'securityAudit' => route('security-audit'),
                'securityAuditRecords' => route('security-audit.records'),
            ],
        ];
    }

    public function login(Request $request): JsonResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'string', 'email', 'max:254'],
            'password' => ['required', 'string', 'max:1024'],
            'remember' => ['sometimes', 'boolean'],
        ]);
        $credentials['email'] = Str::lower(trim($credentials['email']));
        $key = 'login:'.hash('sha256', $credentials['email'].'|'.$request->ip());

        if (RateLimiter::tooManyAttempts($key, 5)) {
            \App\Services\SecurityAudit::record('authentication', 'auth.sign_in_throttled', metadata: ['attempted_email' => $credentials['email']], outcome: 'denied', anonymous: true);
            return response()->json(['message' => 'Too many attempts. Please try again in '.RateLimiter::availableIn($key).' seconds.'], 429);
        }

        if (!Auth::attempt(['email' => $credentials['email'], 'password' => $credentials['password'], 'is_active' => true], $request->boolean('remember'))) {
            RateLimiter::hit($key, 60);
            throw ValidationException::withMessages(['email' => 'The email or password is incorrect. Please try again.']);
        }

        RateLimiter::clear($key);
        if (!$request->boolean('remember')) {
            $cookies = app('cookie');
            $cookies->queue($cookies->forget(Auth::guard()->getRecallerName()));
        }
        $request->session()->regenerate();
        $request->session()->put('auth_version', $request->user()->session_version);
        $request->user()->forceFill(['last_login_at' => now()])->save();

        $intended = $request->session()->pull('url.intended');
        $role = $request->user()->role;
        $redirect = match ($role) {
            User::MARKETING_ROLE => route('marketing.workspace'),
            'accounting', 'finance' => $intended ?? route('utak-pos'),
            default => $intended ?? route('dashboard'),
        };

        $request->session()->flash('logged_in', true);
        return response()->json(['redirect' => $redirect]);
    }

    public function logout(Request $request): JsonResponse|RedirectResponse
    {
        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        $request->session()->flash('logged_out', true);

        return $request->expectsJson()
            ? response()->json(['redirect' => route('login')])
            : redirect()->route('login');
    }

    public function sendResetLink(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email', 'max:254']]);
        \App\Services\SecurityAudit::record('authentication', 'auth.password_reset_requested', metadata: ['attempted_email' => Str::lower(trim($data['email']))], anonymous: true);
        Password::sendResetLink(['email' => Str::lower(trim($data['email'])), 'is_active' => true]);

        return response()->json(['message' => 'If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder.']);
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => ['required', 'string'],
            'email' => ['required', 'email', 'max:254'],
            'password' => ['required', 'confirmed', PasswordRule::min(8), 'max:128'],
        ]);
        $data['email'] = Str::lower(trim($data['email']));
        $data['is_active'] = true;
        $status = Password::reset($data, function (User $user, string $password): void {
            \Illuminate\Support\Facades\DB::transaction(function () use ($user, $password) {
            $user->forceFill(['password' => $password, 'remember_token' => Str::random(60), 'session_version' => $user->session_version + 1])->save();
            \Illuminate\Support\Facades\DB::table('sessions')->where('user_id', $user->id)->delete();
            event(new PasswordReset($user));
            });
        });

        if ($status !== Password::PASSWORD_RESET) {
            \App\Services\SecurityAudit::record('authentication', 'auth.password_reset_failed', metadata: ['attempted_email' => $data['email']], outcome: 'failure', anonymous: true);
            throw ValidationException::withMessages(['email' => 'This reset link is invalid or has expired. Please request a new one.']);
        }

        return response()->json(['message' => 'Your password has been updated. You can now sign in.']);
    }
}
