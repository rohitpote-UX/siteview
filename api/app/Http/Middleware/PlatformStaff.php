<?php

namespace App\Http\Middleware;

use App\Models\PlatformAdmin;
use Closure;
use Illuminate\Http\Request;

/** The guard already refuses company logins. This is the second lock on the same door. */
class PlatformStaff
{
    public function handle(Request $request, Closure $next)
    {
        abort_unless($request->user() instanceof PlatformAdmin && $request->user()->is_active, 401);

        return $next($request);
    }
}
