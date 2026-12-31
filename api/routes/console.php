<?php

use Illuminate\Support\Facades\Schedule;

// The server's cron must run "php artisan schedule:run" every minute.
Schedule::command('notify:run')->everyFiveMinutes()->withoutOverlapping(10);
