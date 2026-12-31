<?php

namespace App\Console\Commands;

use App\Models\Attendance;
use App\Models\DailyReport;
use App\Models\Headcount;
use App\Models\MaterialRequest;
use App\Models\Notice;
use App\Models\Project;
use App\Models\PushSubscription;
use App\Models\Task;
use App\Models\Transaction;
use App\Models\User;
use App\Services\Notify;
use Illuminate\Console\Command;
use Illuminate\Support\Collection;

/** Runs every five minutes. Writes the day's reminders when their time comes and sends anything still waiting. */
class NotifyRun extends Command
{
    protected $signature = 'notify:run';

    protected $description = 'Send phone notifications and daily reminders';

    public function handle(): void
    {
        $due = collect(['morning', 'attendance', 'report'])->filter(fn ($w) => Notify::between(config("siteview.push.$w")));
        if ($due->isNotEmpty()) {
            foreach (User::whereIn('id', PushSubscription::select('user_id'))->where('is_active', true)->where('role', '!=', 'client')->with('business')->get() as $user) {
                if ($user->business->state() !== 'active') {
                    continue;
                }
                if ($user->role === 'owner' && $due->contains('morning')) {
                    $this->plan($user);
                }
                // Nobody is signed in here, so the company limit is written out. Never drop it: project.all means "all of this company's".
                $sites = Project::where('business_id', $user->business_id)->visibleTo($user)->where('status', 'active')->orderBy('name')->get();
                if ($sites->isNotEmpty()) {
                    $due->each(fn ($w) => $this->{$w}($user, $sites));
                }
            }
        }
        Notify::deliver();
        Notice::whereNotNull('done_at')->where('created_at', '<', now()->subDays(60))->delete();
    }

    private function remind(User $user, string $what, array $title, array $body, string $link): void
    {
        Notify::tell(collect([$user]), 'reminders', $what.':'.today()->toDateString(), $title, $body, $link);
    }

    private function names(Collection $sites): array
    {
        return Notify::hint('{0}', $sites->pluck('name')->join(', '));
    }

    /** Once at 15 days, 7 days and 1 day. If the server was off on that morning, it goes out the next one. */
    private function plan(User $user): void
    {
        $end = $user->business->ends_on;
        $days = $end ? (int) today()->diffInDays($end) : null;
        $step = $end ? collect([1, 7, 15])->first(fn ($d) => $days <= $d) : null;
        if ($step) {
            $title = match ($days) {
                0 => Notify::hint('Your Site View plan ends today'),
                1 => Notify::hint('Your Site View plan ends tomorrow'),
                default => Notify::hint('Your Site View plan ends in {0} days', $days),
            };
            Notify::tell(collect([$user]), 'reminders', "plan:$step:{$end->toDateString()}", $title, Notify::hint('Renew before then, so your team can keep adding entries.'), '/settings');
        }
    }

    private function morning(User $user, Collection $sites): void
    {
        $ids = $sites->pluck('id');
        $bills = $user->allowed('finance.approve') ? Transaction::whole()->whereIn('project_id', $ids)->where('approval', 'pending')->whereNull('voided_at')->count() : 0;
        $requests = $user->allowed('material.approve') ? MaterialRequest::whereIn('project_id', $ids)->where('status', 'requested')->count() : 0;
        if ($bills + $requests) {
            $this->remind($user, 'approve', Notify::hint($bills + $requests === 1 ? '1 thing is waiting for your approval' : '{0} things are waiting for your approval', $bills + $requests),
                Notify::hint('Bills: {0}. Material requests: {1}.', $bills, $requests), '/approvals');
        }
        $tasks = ! $user->business->has('tasks') ? collect() : Task::whereIn('project_id', $ids)->where('assignee_id', $user->id)->whereNotIn('status', ['done', 'verified'])->whereDate('due_date', today())->get();
        if ($tasks->isNotEmpty()) {
            $this->remind($user, 'tasks', Notify::hint($tasks->count() === 1 ? 'You have 1 task due today' : 'You have {0} tasks due today', $tasks->count()),
                Notify::hint('{0}', $tasks->take(3)->pluck('title')->join(', ')), "/projects/{$tasks->first()->project_id}/tasks");
        }
    }

    /** Sites where people have been working lately. A day off is not a missed day, so Sunday counts only if last Sunday did. */
    private function working(Collection $sites): Collection
    {
        $from = today()->isSunday() ? today()->subDays(7) : today()->subDays(6);
        $to = today()->isSunday() ? $from : today()->subDay();
        $in = fn ($q) => $q->whereIn('project_id', $sites->pluck('id'))->whereDate('date', '>=', $from)->whereDate('date', '<=', $to)->pluck('project_id');
        $busy = $in(Attendance::where('status', '!=', 'absent'))->concat($in(Headcount::where('count', '>', 0)))->concat($in(DailyReport::query()));

        return $sites->whereIn('id', $busy);
    }

    private function attendance(User $user, Collection $sites): void
    {
        if (! in_array($user->role, ['supervisor', 'engineer']) || ! $user->allowed('labour.mark')) {
            return;
        }
        $done = Attendance::whereDate('date', today())->pluck('project_id')->concat(Headcount::whereDate('date', today())->pluck('project_id'));
        $left = $this->working($sites)->whereNotIn('id', $done);
        if ($left->isNotEmpty()) {
            $this->remind($user, 'attendance', Notify::hint('Attendance is not marked yet'), $this->names($left), '/today?do=attendance');
        }
    }

    private function report(User $user, Collection $sites): void
    {
        if (! in_array($user->role, ['supervisor', 'engineer']) || ! $user->allowed('report.submit')) {
            return;
        }
        $left = $this->working($sites)->whereNotIn('id', DailyReport::whereDate('date', today())->pluck('project_id'));
        if ($left->isNotEmpty()) {
            $this->remind($user, 'report', Notify::hint("Today's report is not sent yet"), $this->names($left), '/today?do=report');
        }
    }
}
