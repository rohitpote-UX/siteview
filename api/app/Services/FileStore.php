<?php

namespace App\Services;

use App\Models\Project;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\URL;

/** Files live on the private disk. They are only reachable through short-lived signed links. */
class FileStore
{
    public const IMAGE = ['required', 'file', 'mimes:jpg,jpeg,png,webp', 'max:15360'];

    public const BILL = ['nullable', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:20480'];

    public const DOCUMENT = ['required', 'file', 'extensions:jpg,jpeg,png,webp,pdf,doc,docx,xls,xlsx,csv,dwg,dxf', 'max:35840'];

    public static function put(UploadedFile $file, Project $project, string $folder): string
    {
        return $file->store("b{$project->business_id}/p{$project->id}/{$folder}", 'local');
    }

    /** The expiry is rounded to the day so the same photo keeps one URL and the browser can cache it. */
    public static function url(string $type, int $id): string
    {
        return URL::temporarySignedRoute('file', today()->addDays(2), ['type' => $type, 'id' => $id], absolute: false);
    }
}
