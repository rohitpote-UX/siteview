<?php

use Illuminate\Support\Facades\Route;

// Simple hosting: copy web/dist into api/public and this one site serves both the app and the API.
Route::get('/{path?}', fn () => is_file(public_path('index.html'))
    ? response()->file(public_path('index.html'), ['Cache-Control' => 'no-cache'])
    : response('Site View API is running. The app is served from web/.'))->where('path', '^(?!api(/|$)).*');
