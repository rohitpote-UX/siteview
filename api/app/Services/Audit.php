<?php

namespace App\Services;

use App\Models\AuditLog;

class Audit
{
    public static function log(string $action, string $subject, ?int $projectId = null, array $details = []): void
    {
        AuditLog::create([
            'user_id' => auth()->id(), 'project_id' => $projectId, 'action' => $action,
            'subject' => mb_substr($subject, 0, 120), 'details' => $details ?: null, 'created_at' => now(),
        ]);
    }
}
