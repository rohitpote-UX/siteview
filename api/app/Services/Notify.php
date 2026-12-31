<?php

namespace App\Services;

use App\Models\Notice;
use App\Models\Project;
use App\Models\PushSubscription;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Laravel\Sanctum\PersonalAccessToken;
use Minishlink\WebPush\Subscription;
use Minishlink\WebPush\WebPush;

/**
 * Phone notifications. A notice is saved together with the change that caused it, so a failed save tells nobody,
 * and it is sent once the reply has gone out. What could not be sent is tried again by notify:run.
 *
 * Anyone can read a lock screen, so a notice never carries an amount.
 */
class Notify
{
    /** Everyone on this project's team who can do something about it, except whoever caused it. */
    public static function team(Project $project, string $ability, string $kind, string $key, array $title, array $body, string $link, bool $urgent = false): void
    {
        $members = $project->members()->pluck('users.id');
        $users = User::where('business_id', $project->business_id)->where('is_active', true)->with('business')->get()
            ->filter(fn ($u) => $u->allowed($ability) && ($u->allowed('project.all') || $members->contains($u->id)));
        self::tell($users, $kind, $key, $title, $body, $link, $project->id, $urgent);
    }

    /** The homeowners invited to this project. */
    public static function clients(Project $project, string $key, array $title, array $body): void
    {
        self::tell($project->members()->where('role', 'client')->get(), 'client', $key, $title, $body, '/', $project->id);
    }

    public static function person(?int $userId, Project $project, string $kind, string $key, array $title, array $body, string $link): void
    {
        self::tell(User::where('business_id', $project->business_id)->whereKey($userId)->get(), $kind, $key, $title, $body, $link, $project->id);
    }

    public static function tell(Collection $users, string $kind, string $key, array $title, array $body, string $link, ?int $projectId = null, bool $urgent = false): void
    {
        // Everyone told at once is from one company.
        if (! config('siteview.push.private') || ! $users->first()?->business->has('notifications')) {
            return;
        }
        $phones = PushSubscription::whereIn('user_id', $users->pluck('id'))->distinct()->pluck('user_id');
        $rows = $users->where('id', '!=', auth()->id())->where('is_active', true)->whereIn('id', $phones)->filter(fn ($u) => self::wants($u, $kind))->map(fn ($u) => [
            'business_id' => $u->business_id, 'user_id' => $u->id, 'project_id' => $projectId, 'key' => $key, 'kind' => $kind,
            'title' => json_encode($title), 'body' => json_encode($body), 'link' => $link, 'urgent' => $urgent, 'created_at' => now(),
        ]);
        if ($rows->isNotEmpty() && DB::table('notices')->insertOrIgnore($rows->values()->all())) {
            defer(fn () => self::deliver(), 'notify');
        }
    }

    public static function hint(string $sentence, ...$values): array
    {
        return Suggest::hint($sentence, ...$values);
    }

    public static function wants(User $user, string $kind): bool
    {
        return ($user->notify[$kind] ?? true) === true;
    }

    /** Is it between these two times? The second may be tomorrow morning. */
    public static function between(array $window): bool
    {
        [$from, $to] = $window;
        $now = now()->format('H:i');

        return $from <= $to ? $now >= $from && $now < $to : $now >= $from || $now < $to;
    }

    /** Sends whatever is waiting. Safe to run twice at once: each notice is claimed before it is sent. */
    public static function deliver(): void
    {
        $waiting = Notice::with('user')->whereNull('done_at')->orderBy('id')->limit(200)
            ->when(self::between(config('siteview.push.quiet')), fn ($q) => $q->where('urgent', true))->get();

        foreach ($waiting as $n) {
            if (! Notice::whereKey($n->id)->whereNull('done_at')->update(['done_at' => now()])) {
                continue;
            }
            $user = $n->user;
            // Things may have changed since it was written: the person left, or no longer works on this project.
            $allowed = $user?->is_active && self::wants($user, $n->kind) && $n->created_at->gt(now()->subDay())
                && (! $n->project_id || Project::where('business_id', $user->business_id)->visibleTo($user)->whereKey($n->project_id)->exists());
            if ($allowed && ! self::push($user, self::say($n->title, $user->language), self::say($n->body, $user->language), $n->link, $n->key, $n->urgent)) {
                Notice::whereKey($n->id)->update(['done_at' => null]);
            }
        }
    }

    /** The same {t, v} sentences the app uses, translated from lang/mr.json and lang/hi.json. */
    public static function say(array $hint, ?string $lang): string
    {
        $values = [];
        foreach ($hint['v'] ?? [] as $i => $v) {
            $values['{'.$i.'}'] = (string) $v;
        }

        return strtr(__($hint['t'], [], $lang ?: 'en'), $values);
    }

    /** Sends to every phone this person is signed in on. False means nothing got through and it is worth another try. */
    public static function push(User $user, string $title, string $body, string $link, string $tag, bool $urgent = false, ?string $only = null): bool
    {
        $phones = PushSubscription::where('user_id', $user->id)->when($only, fn ($q) => $q->where('endpoint_hash', $only))->get();
        // A sign-in that has ended takes its notifications with it, however it ended.
        $live = PersonalAccessToken::whereIn('id', $phones->pluck('token_id'))->where('tokenable_id', $user->id)->pluck('id');
        $phones->whereNotIn('token_id', $live)->each->delete();
        $phones = $phones->whereIn('token_id', $live);
        if ($phones->isEmpty()) {
            return $only === null;
        }

        $sent = false;
        $retry = false;
        try {
            $push = app(WebPush::class);
            $payload = json_encode(['title' => $title, 'body' => $body, 'url' => $link, 'tag' => $tag], JSON_UNESCAPED_UNICODE);
            foreach ($phones as $p) {
                $report = $push->sendOneNotification(new Subscription($p->endpoint, $p->p256dh, $p->auth, 'aes128gcm'), $payload, ['TTL' => 14400, 'urgency' => $urgent ? 'high' : 'normal']);
                if ($report->isSuccess()) {
                    $sent = true;
                } elseif ($report->isSubscriptionExpired()) {
                    $p->delete();
                } else {
                    $status = $report->getResponse()?->getStatusCode();
                    Log::warning('Push not delivered', ['subscription' => $p->id, 'status' => $status]);
                    $retry = $retry || $status === null || $status === 429 || $status >= 500;
                }
            }
        } catch (\Throwable $e) {
            Log::error('Push could not be sent', ['error' => $e->getMessage()]);
            $retry = true;
        }

        return $sent || ($only === null && ! $retry);
    }

    /** Only the delivery services browsers really use. Without this, a made-up address could aim our server at anything. */
    public static function trusted(string $endpoint): bool
    {
        $u = parse_url($endpoint);

        return is_array($u) && ($u['scheme'] ?? '') === 'https' && ! isset($u['port']) && ! isset($u['user'])
            && Str::is(config('siteview.push.hosts'), strtolower($u['host'] ?? ''));
    }
}
