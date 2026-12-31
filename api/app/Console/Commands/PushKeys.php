<?php

namespace App\Console\Commands;

use Base64Url\Base64Url;
use Illuminate\Console\Command;

/** Makes this server's notification keys once. Changing them later would silence every phone, so it refuses. */
class PushKeys extends Command
{
    protected $signature = 'push:keys';

    protected $description = 'Create the keys for phone notifications and save them in .env';

    public function handle(): int
    {
        if (config('siteview.push.private')) {
            $this->info('This server already has notification keys. Nothing changed.');

            return self::SUCCESS;
        }
        $conf = getenv('OPENSSL_CONF');
        $key = openssl_pkey_new(['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC] + ($conf ? ['config' => $conf] : []));
        if (! $key) {
            $this->error('OpenSSL could not make a key. Set OPENSSL_CONF to the full path of openssl.cnf and try again.');

            return self::FAILURE;
        }
        $ec = openssl_pkey_get_details($key)['ec'];
        $pad = fn (string $s) => str_pad($s, 32, "\0", STR_PAD_LEFT);
        $env = base_path('.env');
        $text = preg_replace('/^VAPID_(PUBLIC|PRIVATE)_KEY=.*\R?/m', '', file_get_contents($env));
        file_put_contents($env, rtrim($text)."\n\nVAPID_PUBLIC_KEY=".Base64Url::encode("\x04".$pad($ec['x']).$pad($ec['y']))."\nVAPID_PRIVATE_KEY=".Base64Url::encode($pad($ec['d']))."\n", LOCK_EX);
        $this->info('Notification keys are saved in .env. Keep a copy: if they are lost, everyone has to turn notifications on again.');
        if (! preg_match('/^(https:|mailto:)/', (string) config('siteview.push.subject'))) {
            $this->warn('Before going online, set VAPID_SUBJECT in .env to your https address, or mailto: and an email. Apple refuses anything else.');
        }

        return self::SUCCESS;
    }
}
