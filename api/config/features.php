<?php

/*
 * Every part of Site View that can be switched on or off for one company, from the Super Admin panel.
 *
 * needs      it is of no use without these, so it stays off while one of them is off
 * abilities  what nobody in the company can do while it is off, whatever their role
 * core       on for a company nobody has set up by hand
 *
 * Switching something off never deletes anything. Projects, team, settings and the full export are always on.
 */
return [
    'groups' => ['site' => 'On site', 'money' => 'Money', 'buying' => 'Buying and machines', 'client' => 'Clients', 'help' => 'Less typing'],

    'list' => [
        'tasks' => ['group' => 'site', 'core' => true, 'name' => 'Tasks', 'about' => 'Give work to people, with dates and checks.'],
        'reports' => ['group' => 'site', 'core' => true, 'name' => 'Daily reports and photos', 'about' => 'What was finished today, with dated photos.', 'abilities' => ['report.submit']],
        'labour' => ['group' => 'site', 'core' => true, 'name' => 'Worker attendance and wages', 'about' => 'Mark workers, overtime, wages and advances.', 'abilities' => ['labour.mark', 'labour.wages']],
        'issues' => ['group' => 'site', 'core' => true, 'name' => 'Issues', 'about' => 'Report a problem with a photo and follow it until it is closed.', 'abilities' => ['issue.report']],
        'documents' => ['group' => 'site', 'core' => true, 'name' => 'Drawings and documents', 'about' => 'Revisions, approval and sharing.', 'abilities' => ['docs.manage']],
        'snags' => ['group' => 'site', 'needs' => ['issues'], 'name' => 'Snag list', 'about' => 'Small defects room by room, each with a person and a date.'],
        'checklists' => ['group' => 'site', 'name' => 'Quality and safety checks', 'about' => 'Checklists before concreting, waterproofing and so on. A failed point becomes an issue.'],
        'check_in' => ['group' => 'site', 'name' => 'Staff check-in with location', 'about' => 'Staff tap when they reach and leave a site. Location is taken only at that tap.'],

        'money' => ['group' => 'money', 'core' => true, 'name' => 'Bills, payments and budget', 'about' => 'Costs, client bills, approvals and balances.', 'abilities' => ['finance.view', 'finance.record', 'finance.approve', 'income.view', 'expense.submit']],
        'quotes' => ['group' => 'money', 'needs' => ['money'], 'name' => 'Quotations and running bills', 'about' => 'Item-wise quotation (BOQ), client approval, then RA bills by measured quantity.'],
        'subcontracts' => ['group' => 'money', 'needs' => ['money'], 'name' => 'Subcontractor work orders', 'about' => 'Agreed rates, measured RA bills, retention and TDS.'],
        'petty_cash' => ['group' => 'money', 'needs' => ['money'], 'name' => 'Site cash', 'about' => 'Cash given to site staff, what they spent and what is left.'],

        'materials' => ['group' => 'buying', 'core' => true, 'name' => 'Materials and stock', 'about' => 'Request, approve, order, receive and use.', 'abilities' => ['material.request', 'material.approve', 'stock.manage']],
        'supplier_quotes' => ['group' => 'buying', 'needs' => ['materials'], 'name' => 'Compare supplier rates', 'about' => 'Write down each supplier\'s rate and see the lowest before ordering.'],
        'machines' => ['group' => 'buying', 'name' => 'Machines and hire', 'about' => 'JCB hours, shuttering on rent, diesel and return dates.'],

        'portal' => ['group' => 'client', 'core' => true, 'name' => 'Client app', 'about' => 'The homeowner sees what you publish.', 'abilities' => ['portal.manage']],
        'selections' => ['group' => 'client', 'needs' => ['portal'], 'name' => 'Client choices with prices', 'about' => 'Offer two or more options, such as tiles, each with its cost.'],
        'leads' => ['group' => 'client', 'name' => 'Enquiries', 'about' => 'New customers, follow-up dates, won and lost.'],

        'assistant' => ['group' => 'help', 'core' => true, 'name' => 'Assistant', 'about' => 'Fills forms from earlier records and suggests the next step.'],
        'notifications' => ['group' => 'help', 'core' => true, 'name' => 'Phone notifications', 'about' => 'Approvals, tasks and reminders on the phone.'],
        'bill_reading' => ['group' => 'help', 'core' => true, 'needs' => ['money'], 'name' => 'Read bills from a photo', 'about' => 'Uses paid AI. The company\'s owner must also agree in Settings.'],
    ],

    /*
     * A starting point for each kind of business. Everything can be changed afterwards.
     * add: on top of the core features. without: core features they rarely want. stages: [name, share of the work].
     */
    'kinds' => [
        'contractor' => ['name' => 'Building contractor', 'add' => ['snags', 'checklists', 'subcontracts', 'petty_cash', 'machines'], 'without' => []],
        'small' => ['name' => 'Small contractor, 1 to 3 sites', 'add' => ['petty_cash'], 'without' => []],
        'developer' => ['name' => 'Builder or developer', 'add' => ['snags', 'checklists', 'subcontracts', 'supplier_quotes', 'petty_cash', 'machines', 'check_in', 'leads'], 'without' => []],
        'interior' => ['name' => 'Interior designer or fit-out', 'add' => ['quotes', 'selections', 'leads', 'snags', 'subcontracts', 'petty_cash'], 'without' => [],
            'stages' => [['Site measurement', 4], ['Design and drawings', 12], ['Demolition and civil work', 10], ['Plumbing', 6], ['Electrical', 10], ['False ceiling', 10], ['Carpentry', 26], ['Painting', 10], ['Finishing and handover', 12]]],
        'civil' => ['name' => 'Civil or infrastructure contractor', 'add' => ['quotes', 'subcontracts', 'machines', 'checklists', 'supplier_quotes', 'petty_cash', 'check_in'], 'without' => ['portal'],
            'stages' => [['Site preparation', 8], ['Excavation', 20], ['Foundation', 20], ['Structure', 32], ['Finishing and handover', 20]]],
        'consultant' => ['name' => 'Architect or project consultant', 'add' => ['checklists', 'snags', 'selections', 'leads', 'check_in'], 'without' => ['money', 'materials', 'labour', 'bill_reading']],
    ],

    // Ready-made checklists a company can add in one tap. A site engineer should review them before relying on them.
    'checklists' => [
        ['name' => 'Before pouring a slab', 'kind' => 'quality', 'items' => ['Shuttering is level and well supported', 'Steel size and spacing match the approved drawing', 'Cover blocks are in place', 'Electrical and plumbing sleeves are fixed', 'Shuttering is clean and wet', 'Vibrator and spare are working']],
        ['name' => 'Before pouring columns', 'kind' => 'quality', 'items' => ['Column position matches the drawing', 'Steel and rings match the approved drawing', 'Cover blocks are in place', 'Shuttering is in plumb', 'Starter is clean and rough']],
        ['name' => 'Bathroom waterproofing', 'kind' => 'quality', 'items' => ['Surface is clean and cracks are filled', 'Pipe joints are sealed', 'Coating goes up the walls', 'Water stood for the agreed time', 'No damp below or on the outside wall']],
        ['name' => 'Tiles and flooring', 'kind' => 'quality', 'items' => ['Tiles match the approved sample', 'No hollow sound when tapped', 'Lines and joints are straight', 'Slope goes to the drain', 'Tiles are covered against damage']],
        ['name' => 'Weekly safety walk', 'kind' => 'safety', 'items' => ['Everyone wears a helmet and shoes', 'Open edges and shafts are closed', 'Scaffolding is tied and has planks', 'Wires are off the ground and covered', 'First-aid box is complete', 'Drinking water and shade are there']],
        ['name' => 'Work at height', 'kind' => 'safety', 'items' => ['Safety belts are worn and tied', 'Ladder is tied at the top', 'Nobody works below', 'Weather is safe for the work']],
    ],
];
