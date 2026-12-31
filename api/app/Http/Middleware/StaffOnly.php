<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

/** Clients never reach an internal route, even one without its own ability check. */
class StaffOnly
{
    public function handle(Request $request, Closure $next)
    {
        abort_if($request->user()->isClient(), 403, 'This area is for the project team.');

        return $next($request);
    }
}
