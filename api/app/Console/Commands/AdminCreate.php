<?php

namespace App\Console\Commands;

use App\Models\PlatformAdmin;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

/** The first person who can open the Super Admin panel. They add everyone else from inside it. */
class AdminCreate extends Command
{
    protected $signature = 'admin:create';

    protected $description = 'Create a full admin for the Super Admin panel, or give one a new password';

    public function handle(): int
    {
        $email = strtolower(trim((string) $this->ask('Email')));
        $admin = PlatformAdmin::where('email', $email)->first();
        if ($admin && ! $this->confirm("{$admin->name} already has a login. Set a new password for it?")) {
            return self::SUCCESS;
        }
        $data = ['email' => $email, 'name' => $admin?->name ?? $this->ask('Name'),
            'password' => $this->secret('Password, at least 12 characters (nothing shows while you type)'), 'password_confirmation' => $this->secret('The same password again')];
        $check = Validator::make($data, ['email' => ['required', 'email', 'max:190'], 'name' => ['required', 'string', 'max:120'], 'password' => ['required', 'string', 'min:12', 'confirmed']]);
        if ($check->fails()) {
            collect($check->errors()->all())->each(fn ($e) => $this->error($e));

            return self::FAILURE;
        }
        $admin = PlatformAdmin::updateOrCreate(['email' => $email], ['name' => $data['name'], 'password' => $data['password'], 'role' => 'full', 'is_active' => true]);
        $admin->tokens()->delete();
        DB::table('platform_logs')->insert(['admin_id' => $admin->id, 'action' => 'admin.console', 'subject' => $admin->name, 'created_at' => now()]);
        $this->info('Done. Sign in at /admin on your Site View address.');

        return self::SUCCESS;
    }
}
