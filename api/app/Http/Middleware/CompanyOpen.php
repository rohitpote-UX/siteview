<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;

/** Read-only means exactly that: everything can be seen and downloaded, nothing can be changed. */
class CompanyOpen
{
    private const ALWAYS = ['api/me', 'api/logout', 'api/push', 'api/push/*'];

    public function handle(Request $request, Closure $next)
    {
        abort_unless($request->user() instanceof User && $request->user()->is_active, 401);
        $state = $request->user()->business->state();
        abort_if($state === 'closed', 401, 'This company account is closed.');
        abort_if($state === 'read_only' && ! $request->isMethodSafe() && ! $request->is(...self::ALWAYS), 403, 'Your company account is read-only now. You can still see and download everything.');

        return $next($request);
    }
}
