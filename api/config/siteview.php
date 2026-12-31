<?php

/*
 * Who can do what. A user's permission_overrides ({"income.view": false}) win over the role.
 */
$all = ['project.manage', 'project.all', 'task.manage', 'task.update', 'task.verify', 'report.submit', 'issue.report',
    'expense.submit', 'finance.view', 'finance.record', 'finance.approve', 'income.view', 'material.request',
    'material.approve', 'stock.manage', 'labour.mark', 'labour.wages', 'docs.manage', 'portal.manage', 'team.manage',
    'audit.view', 'export.all'];

return [
    'abilities' => $all,

    'roles' => [
        'owner' => $all,
        'admin' => array_values(array_diff($all, ['export.all'])),
        'manager' => ['project.manage', 'task.manage', 'task.update', 'task.verify', 'report.submit', 'issue.report', 'expense.submit',
            'finance.view', 'finance.record', 'material.request', 'material.approve', 'stock.manage', 'labour.mark', 'labour.wages',
            'docs.manage', 'portal.manage'],
        'engineer' => ['task.manage', 'task.update', 'task.verify', 'report.submit', 'issue.report', 'expense.submit', 'material.request',
            'labour.mark', 'docs.manage'],
        'supervisor' => ['task.update', 'report.submit', 'issue.report', 'expense.submit', 'material.request', 'stock.manage', 'labour.mark'],
        'accountant' => ['project.all', 'expense.submit', 'finance.view', 'finance.record', 'income.view', 'labour.wages'],
        'purchase' => ['project.all', 'expense.submit', 'material.request', 'material.approve', 'stock.manage'],
        'storekeeper' => ['material.request', 'stock.manage', 'issue.report'],
        'client' => [],
    ],

    // Phone notifications. Times are India time.
    'push' => [
        'subject' => env('VAPID_SUBJECT') ?: env('APP_URL', 'http://localhost'),
        'public' => env('VAPID_PUBLIC_KEY'),
        'private' => env('VAPID_PRIVATE_KEY'),
        // The browser makers' delivery services. The server will not send to any other address.
        'hosts' => ['fcm.googleapis.com', 'updates.push.services.mozilla.com', '*.push.services.mozilla.com', '*.notify.windows.com', '*.push.apple.com'],
        'kinds' => ['approvals', 'answers', 'tasks', 'issues', 'client', 'reminders'],
        'quiet' => ['21:00', '07:00'], // held until morning, except serious issues
        'morning' => ['09:00', '12:00'], 'attendance' => ['10:30', '13:00'], 'report' => ['18:30', '20:45'], // [from, give up after]
    ],

    // Reading a bill photo with Claude. Off until the owner agrees in Settings.
    'bill_reading' => [
        'key' => env('ANTHROPIC_API_KEY'),
        'model' => env('BILL_READING_MODEL', 'claude-opus-5-6'),
        'monthly_limit' => (int) env('BILL_READING_MONTHLY_LIMIT', 100), // per company
        'max_input_tokens' => 30000, // a long PDF would cost far more than a bill
    ],

    // Default stages. Weight is the share of the whole job, so painting never counts like foundation.
    'stages' => [
        ['Site preparation', 3], ['Excavation', 5], ['Foundation', 14], ['Plinth', 6], ['Structure', 26], ['Brickwork', 10],
        ['Plumbing', 6], ['Electrical', 6], ['Plastering', 8], ['Flooring', 7], ['Painting', 5], ['Finishing and handover', 4],
    ],

    // The usual jobs in each stage: [title, days]. Offered when someone adds tasks. Translated in web/src/lib/words.ts.
    'stage_tasks' => [
        'Site preparation' => [['Clear and level the site', 3], ['Mark the building lines', 2], ['Arrange water and electricity', 5]],
        'Excavation' => [['Dig the foundation pits', 5], ['Check pit depth and level', 1], ['Anti-termite treatment', 1]],
        'Foundation' => [['Lay the PCC bed', 2], ['Tie footing steel', 4], ['Check steel before concreting', 1], ['Pour footing concrete', 2], ['Cure the footings', 7]],
        'Plinth' => [['Tie plinth beam steel', 3], ['Pour the plinth beam', 1], ['Fill and compact soil', 4], ['Damp-proof course', 1]],
        'Structure' => [['Tie column steel', 3], ['Pour the columns', 2], ['Fix slab shuttering', 6], ['Tie slab steel', 4], ['Check steel before concreting', 1], ['Pour the slab', 1], ['Cure the slab', 10]],
        'Brickwork' => [['Build outer walls', 8], ['Build inner walls', 6], ['Cast lintels', 3], ['Check wall line and level', 1]],
        'Plumbing' => [['Cut and lay wall pipes', 5], ['Pressure test the pipes', 1], ['Bathroom waterproofing', 4], ['Water test bathrooms', 2]],
        'Electrical' => [['Fix conduits and boxes', 5], ['Pull the wires', 5], ['Fit the distribution board', 2], ['Test the circuits', 1]],
        'Plastering' => [['Inside plaster', 10], ['Outside plaster', 8], ['Cure the plaster', 7]],
        'Flooring' => [['Lay floor tiles', 8], ['Lay bathroom tiles', 5], ['Grout and clean tiles', 2]],
        'Painting' => [['Putty and primer', 6], ['First coat of paint', 4], ['Final coat of paint', 4]],
        'Finishing and handover' => [['Fit doors and windows', 5], ['Fit taps and switches', 3], ['Make the snag list', 1], ['Deep clean', 2], ['Walk the client through', 1]],
    ],
];
