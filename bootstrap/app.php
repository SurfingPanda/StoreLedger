<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Routing\Middleware\SubstituteBindings;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->web(prepend: [\App\Http\Middleware\CaptureSecurityActivity::class]);
        $middleware->redirectUsersTo(fn (Request $request) => route(
            $request->user()?->role === \App\Models\User::MARKETING_ROLE ? 'marketing.memo.create' : 'dashboard'
        ));
        $middleware->alias([
            'active' => \App\Http\Middleware\EnsureActiveAccount::class,
            'workspace' => \App\Http\Middleware\EnsureWorkspaceAccess::class,
        ]);
        $middleware->prependToPriorityList(SubstituteBindings::class, \App\Http\Middleware\EnsureActiveAccount::class);
        $middleware->prependToPriorityList(SubstituteBindings::class, \App\Http\Middleware\EnsureWorkspaceAccess::class);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        //
    })->create();
