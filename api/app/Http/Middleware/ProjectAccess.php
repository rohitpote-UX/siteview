<?php

namespace App\Http\Middleware;

use App\Models\Project;
use Closure;
use Illuminate\Http\Request;

/** Loads {project} only if this user may see it. Someone else's project is a 404, not a 403. */
class ProjectAccess
{
    public function handle(Request $request, Closure $next)
    {
        // Implicit binding may have loaded the model already. Re-query it: binding knows nothing about assignments.
        $param = $request->route('project');
        $id = $param instanceof Project ? $param->id : $param;
        $project = Project::visibleTo($request->user())->with('stages')->findOrFail($id);
        $request->route()->setParameter('project', $project);

        return $next($request);
    }
}
