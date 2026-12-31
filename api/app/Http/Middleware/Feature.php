<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

/** Route guard: ->middleware('feature:machines'). Several means any one of them. */
class Feature
{
    public function handle(Request $request, Closure $next, string ...$features)
    {
        abort_unless(collect($features)->contains(fn ($f) => $request->user()->business->has($f)), 403, 'This is not switched on for your company.');

        return $next($request);
    }
}
