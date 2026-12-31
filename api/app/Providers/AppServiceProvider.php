<?php

namespace App\Providers;

use App\Services\BillReader;
use GuzzleHttp\Client as Http;
use Illuminate\Foundation\Console\ServeCommand;
use Illuminate\Support\ServiceProvider;
use Minishlink\WebPush\WebPush;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(WebPush::class, fn () => new WebPush(
            ['VAPID' => ['subject' => config('siteview.push.subject'), 'publicKey' => config('siteview.push.public'), 'privateKey' => config('siteview.push.private')]],
            [], new Http(['timeout' => 5, 'connect_timeout' => 3, 'allow_redirects' => false]), logger: $this->app['log']->driver(),
        ));
        $this->app->bind(BillReader::class, fn () => new BillReader(new Http(['timeout' => 40, 'connect_timeout' => 5])));
    }

    public function boot(): void
    {
        // PHP for Windows does not find its own OpenSSL settings, and notifications need them. It reads them only
        // when it starts, so this is for the programs artisan starts: the dev server, the scheduler and the tests.
        $conf = dirname(PHP_BINARY).'/extras/ssl/openssl.cnf';
        if (PHP_OS_FAMILY === 'Windows' && ! getenv('OPENSSL_CONF') && is_file($conf)) {
            putenv("OPENSSL_CONF=$conf");
            $_SERVER['OPENSSL_CONF'] = $_ENV['OPENSSL_CONF'] = $conf; // only what is also here is handed on
        }
        ServeCommand::$passthroughVariables[] = 'OPENSSL_CONF';
    }
}
