<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

/** Route guard: ->middleware('can.do:finance.record'). Several abilities means any one of them. */
class Can
{
    public function handle(Request $request, Closure $next, string ...$abilities)
    {
        abort_unless(collect($abilities)->contains(fn ($a) => $request->user()->allowed($a)), 403, 'Your role does not allow this.');

        return $next($request);
    }
}
