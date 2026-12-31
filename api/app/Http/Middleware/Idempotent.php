<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Makes every write atomic, and safe to send twice.
 *
 * A phone that loses signal after sending cannot know whether the server got the entry, so it sends the
 * same Idempotency-Key again. The first success is stored and replayed. A failed request stores nothing.
 */
class Idempotent
{
    public function handle(Request $request, Closure $next)
    {
        if ($request->isMethodSafe()) {
            return $next($request);
        }

        $key = $request->header('Idempotency-Key');
        $userId = $request->user()->id;
        abort_if($key !== null && ! Str::isUuid($key), 422, 'Idempotency-Key must be a UUID.');
        $fingerprint = hash('sha256', $request->method().' '.$request->path());

        $outer = DB::transactionLevel();
        DB::beginTransaction();
        try {
            if ($key) {
                try {
                    DB::table('sync_receipts')->insert(['user_id' => $userId, 'key' => $key, 'fingerprint' => $fingerprint, 'created_at' => now(), 'updated_at' => now()]);
                } catch (UniqueConstraintViolationException) {
                    DB::rollBack();
                    $seen = DB::table('sync_receipts')->where('user_id', $userId)->where('key', $key)->first();
                    abort_if(! $seen || $seen->status === null, 409, 'This entry is still being saved.');
                    abort_if($seen->fingerprint !== $fingerprint, 422, 'This Idempotency-Key was used for something else.');

                    return response($seen->response, $seen->status, ['Content-Type' => 'application/json', 'Idempotent-Replay' => 'true']);
                }
            }

            $response = $next($request);

            if ($response->getStatusCode() >= 400) {
                DB::rollBack();

                return $response;
            }

            if ($key) {
                DB::table('sync_receipts')->where('user_id', $userId)->where('key', $key)
                    ->update(['status' => $response->getStatusCode(), 'response' => $response->getContent(), 'updated_at' => now()]);
            }
            DB::commit();

            return $response;
        } catch (\Throwable $e) {
            while (DB::transactionLevel() > $outer) {
                DB::rollBack();
            }
            throw $e;
        }
    }
}
