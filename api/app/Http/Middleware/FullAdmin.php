<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class FullAdmin
{
    public function handle(Request $request, Closure $next)
    {
        abort_unless($request->user()->role === 'full', 403, 'Only a full admin can do this.');

        return $next($request);
    }
}
