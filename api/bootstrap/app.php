<?php

use App\Http\Middleware\Can;
use App\Http\Middleware\CompanyOpen;
use App\Http\Middleware\Feature;
use App\Http\Middleware\FullAdmin;
use App\Http\Middleware\Idempotent;
use App\Http\Middleware\PlatformStaff;
use App\Http\Middleware\ProjectAccess;
use App\Http\Middleware\StaffOnly;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias(['can.do' => Can::class, 'staff' => StaffOnly::class, 'project' => ProjectAccess::class, 'idempotent' => Idempotent::class,
            'feature' => Feature::class, 'company' => CompanyOpen::class, 'platform' => PlatformStaff::class, 'full.admin' => FullAdmin::class]);
        // The API has no login page to redirect to.
        $middleware->redirectGuestsTo(fn () => null);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(fn (Request $request) => $request->is('api/*'));
    })->create();
