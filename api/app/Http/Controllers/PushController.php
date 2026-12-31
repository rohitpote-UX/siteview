<?php

namespace App\Http\Controllers;

use App\Models\PushSubscription;
use App\Models\User;
use App\Services\Notify;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Laravel\Sanctum\PersonalAccessToken;

/** Each person switches notifications on for their own phone and chooses what they hear about. */
class PushController extends Controller
{
    /** Only the kinds this person could ever receive. */
    private function kinds(User $user): array
    {
        $any = fn (string ...$a) => collect($a)->contains(fn ($x) => $user->allowed($x));

        return array_keys(array_filter([
            'approvals' => $any('finance.approve', 'material.approve'),
            'answers' => $any('expense.submit', 'material.request'),
            'tasks' => $any('task.update'),
            'issues' => $any('task.manage'),
            'client' => $user->isClient() || $any('portal.manage'),
            'reminders' => $any('labour.mark', 'report.submit', 'finance.approve', 'material.approve'),
        ]));
    }

    public function show(Request $request)
    {
        $user = $request->user();

        return ['key' => config('siteview.push.private') ? config('siteview.push.public') : null,
            'kinds' => (object) collect($this->kinds($user))->mapWithKeys(fn ($k) => [$k => Notify::wants($user, $k)])->all()];
    }

    public function choose(Request $request)
    {
        $data = $request->validate(['kind' => ['required', Rule::in(config('siteview.push.kinds'))], 'on' => ['required', 'boolean']]);
        $user = $request->user();
        $user->update(['notify' => [$data['kind'] => (bool) $data['on']] + ($user->notify ?? [])]);

        return $this->show($request);
    }

    public function store(Request $request)
    {
        $size = fn (int $bytes) => function ($attribute, $value, $fail) use ($bytes) {
            if (strlen((string) base64_decode(strtr((string) $value, '-_', '+/'), true)) !== $bytes) {
                $fail('This phone did not give a valid address for notifications.');
            }
        };
        $data = $request->validate([
            'endpoint' => ['required', 'string', 'max:1000', fn ($a, $v, $fail) => Notify::trusted((string) $v) || $fail('This phone did not give a valid address for notifications.')],
            'p256dh' => ['required', 'string', 'max:120', $size(65)], 'auth' => ['required', 'string', 'max:60', $size(16)],
        ]);
        $user = $request->user();
        $token = $user->currentAccessToken();
        abort_unless($token instanceof PersonalAccessToken, 403);

        // One phone, one person. If someone else signs in here, it stops being the last person's.
        PushSubscription::updateOrCreate(['endpoint_hash' => hash('sha256', $data['endpoint'])], $data + ['user_id' => $user->id, 'token_id' => $token->id]);
        $keep = PushSubscription::where('user_id', $user->id)->orderByDesc('updated_at')->orderByDesc('id')->limit(10)->pluck('id');
        PushSubscription::where('user_id', $user->id)->whereNotIn('id', $keep)->delete();

        return ['ok' => true];
    }

    public function destroy(Request $request)
    {
        $data = $request->validate(['endpoint' => ['required', 'string', 'max:1000']]);
        PushSubscription::where('user_id', $request->user()->id)->where('endpoint_hash', hash('sha256', $data['endpoint']))->delete();

        return ['ok' => true];
    }

    public function test(Request $request)
    {
        $data = $request->validate(['endpoint' => ['required', 'string', 'max:1000']]);
        $user = $request->user();
        $ok = Notify::push($user, Notify::say(Notify::hint('Notifications are working'), $user->language), Notify::say(Notify::hint('Tap to open Site View.'), $user->language), '/', 'test', true, hash('sha256', $data['endpoint']));
        abort_unless($ok, 422, 'The test could not be sent. Turn notifications off and on, then try again.');

        return ['ok' => true];
    }
}
