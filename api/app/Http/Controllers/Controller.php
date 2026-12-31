<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;

abstract class Controller
{
    /** Emails are stored in small letters, so "is it taken?" has to be asked in small letters too. */
    protected static function lowerEmail(Request $request, string $field = 'email'): void
    {
        if (is_string($email = $request->input($field))) {
            $all = $request->all();
            data_set($all, $field, strtolower(trim($email)));
            $request->merge($all);
        }
    }

    //
}
