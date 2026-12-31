<?php

namespace App\Http\Controllers;

use App\Models\Document;
use App\Models\Inspection;
use App\Models\Issue;
use App\Models\Photo;
use App\Models\Transaction;
use Illuminate\Support\Facades\Storage;

/** Reached only through a signed link that a permission-checked response handed out. */
class FileController extends Controller
{
    public function __invoke(string $type, int $id)
    {
        [$path, $name] = match ($type) {
            'photo' => [Photo::withTrashed()->findOrFail($id)->path, null],
            'issue' => [Issue::findOrFail($id)->photo_path, null],
            'inspection' => [Inspection::findOrFail($id)->photo_path, null],
            'bill' => [Transaction::findOrFail($id)->bill_path, null],
            'document' => (fn ($d) => [$d->path, $d->original_name])(Document::findOrFail($id)),
            default => abort(404),
        };
        abort_unless($path && Storage::disk('local')->exists($path), 404);
        $inline = in_array(strtolower(pathinfo($path, PATHINFO_EXTENSION)), ['jpg', 'jpeg', 'png', 'webp', 'pdf']);
        $headers = ['X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, max-age=86400'];

        return $inline ? Storage::disk('local')->response($path, $name, $headers) : Storage::disk('local')->download($path, $name, $headers);
    }
}
