<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureWorkspaceAccess
{
    public function handle(Request $request, Closure $next, string $workspace): Response
    {
        $user = $request->user();
        $userWorkspace = $user?->role === User::MARKETING_ROLE ? 'marketing' : 'operations';

        abort_unless($user && $workspace === $userWorkspace, 403);

        return $next($request);
    }
}
