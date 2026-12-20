<?php
declare(strict_types=1);

namespace PlayMona;

/**
 * The background music players can pick in the Music panel. Admins upload songs in the
 * admin portal (Content > Music); they are kept in uploads/music/ (deploys never touch
 * uploads/) with the list, in play order, in uploads/music/tracks.json.
 *
 * A song arrives in pieces of up to 1 MB (POST /admin/music/piece), so no web server or
 * PHP upload limit gets in the way, then /admin/music/add checks it really is an MP3,
 * M4A or OGG file and puts it on the list. Until an admin changes anything the list is
 * the songs that come with the site (BUILT_IN, the same as FF.Audio.SONGS in js/audio.js).
 */
class Music
{
    public const PIECE_BYTES = 1024 * 1024;
    public const MAX_BYTES = 20 * 1024 * 1024;
    public const MAX_TRACKS = 60;
    public const KINDS = ['song', 'beat'];   // with lyrics, or instrumental
    public const BUILT_IN = [
        ['src' => 'assets/music/One_World_One_Game.mp3', 'title' => 'One World, One Game', 'kind' => 'song'],
    ];
    private const LIST_FILE = 'tracks.json';

    public function __construct(private string $dir) {}

    /** uploads/music/ in the web root, unless the config says otherwise. */
    public static function defaultDir(): string
    {
        return dirname(__DIR__, 2) . '/uploads/music';
    }

    /** Every song in play order: [{id, src, title, kind, bytes?, added?}]. */
    public function tracks(): array
    {
        $raw = @file_get_contents($this->dir . '/' . self::LIST_FILE);
        $data = $raw === false ? null : json_decode($raw, true);
        if (is_array($data) && isset($data['tracks']) && is_array($data['tracks'])) return $data['tracks'];
        return array_map(fn (array $t) => ['id' => self::builtInId($t['src'])] + $t, self::BUILT_IN);
    }

    /** What players get: no file sizes or dates. */
    public function publicTracks(): array
    {
        return array_map(fn (array $t) => ['id' => $t['id'], 'src' => $t['src'], 'title' => $t['title'], 'kind' => $t['kind']], $this->tracks());
    }

    private static function builtInId(string $src): string
    {
        return 'b' . substr(hash('sha256', $src), 0, 10);
    }

    private static function checkUpload(string $upload): void
    {
        if (!preg_match('/^[a-z0-9]{12,32}$/', $upload)) throw new HttpError(400, 'That upload is not valid. Try again.', 'bad-upload');
    }

    private function partPath(string $upload): string
    {
        return $this->dir . '/.' . $upload . '.part';
    }

    /**
     * Adds one piece of an upload. $offset is where it goes: 0 starts the file again, and
     * any other value must be the size received so far (so a lost piece is noticed).
     * Returns the size received so far.
     */
    public function receive(string $upload, int $offset, string $bytes): int
    {
        self::checkUpload($upload);
        if ($bytes === '') throw new HttpError(400, 'Choose a song.', 'no-song');
        if (strlen($bytes) > self::PIECE_BYTES) throw new HttpError(413, 'That piece is too big.', 'too-big');
        $this->ensureDir();
        $path = $this->partPath($upload);
        if ($offset === 0) {
            $this->cleanOldParts();
            @unlink($path);
        }
        clearstatcache(true, $path);
        $have = is_file($path) ? (int) filesize($path) : 0;
        if ($offset !== $have) throw new HttpError(409, 'Part of the song went missing. Try the upload again.', 'gap');
        if ($have + strlen($bytes) > self::MAX_BYTES) {
            @unlink($path);
            throw new HttpError(413, 'That song is too big. Choose one under ' . intdiv(self::MAX_BYTES, 1024 * 1024) . ' MB.', 'too-big');
        }
        if (file_put_contents($path, $bytes, FILE_APPEND | LOCK_EX) === false) throw new \RuntimeException('Cannot save the song.');
        return $have + strlen($bytes);
    }

    /** The upload is complete: check it, keep it, and put it at the end of the list. Returns the list. */
    public function add(string $upload, string $title, string $kind): array
    {
        self::checkUpload($upload);
        $title = self::cleanTitle($title);
        if (!in_array($kind, self::KINDS, true)) throw new HttpError(400, 'Choose song or beat.', 'bad-kind');
        $tracks = $this->tracks();
        if (count($tracks) >= self::MAX_TRACKS) throw new HttpError(400, 'The list is full. Remove a song first.', 'full');
        $path = $this->partPath($upload);
        $head = @file_get_contents($path, false, null, 0, 16);
        if ($head === false || $head === '') throw new HttpError(400, 'The upload did not arrive. Try again.', 'no-song');
        $ext = self::sniff($head);
        if ($ext === null) {
            @unlink($path);
            throw new HttpError(415, 'Use an MP3, M4A or OGG song file.', 'not-a-song');
        }
        $id = bin2hex(random_bytes(8));
        $name = $id . '.' . $ext;
        if (!rename($path, $this->dir . '/' . $name)) throw new \RuntimeException('Cannot save the song.');
        @chmod($this->dir . '/' . $name, 0644);
        $tracks[] = ['id' => $id, 'src' => '/uploads/music/' . $name, 'title' => $title, 'kind' => $kind,
            'bytes' => (int) filesize($this->dir . '/' . $name), 'added' => nowMs()];
        $this->write($tracks);
        return $tracks;
    }

    /**
     * The admin's new list: [{id, title, kind}] in play order. Songs left out are removed,
     * and an uploaded song's file is deleted. Ids not on the list are ignored.
     */
    public function save(array $wanted): array
    {
        $byId = [];
        foreach ($this->tracks() as $t) $byId[$t['id']] = $t;
        $next = [];
        foreach ($wanted as $w) {
            $id = is_array($w) ? (string) ($w['id'] ?? '') : '';
            if (!isset($byId[$id])) continue;
            $t = $byId[$id];
            unset($byId[$id]);   // each song once
            $t['title'] = self::cleanTitle((string) ($w['title'] ?? $t['title']));
            $kind = (string) ($w['kind'] ?? $t['kind']);
            if (in_array($kind, self::KINDS, true)) $t['kind'] = $kind;
            $next[] = $t;
        }
        foreach ($byId as $gone) {
            if (str_starts_with($gone['src'], '/uploads/music/')) @unlink($this->dir . '/' . basename($gone['src']));
        }
        $this->write($next);
        return $next;
    }

    private static function cleanTitle(string $title): string
    {
        $title = trim((string) preg_replace('/\s+/u', ' ', $title));
        if ($title === '') throw new HttpError(400, 'Give the song a name.', 'no-title');
        if (mb_strlen($title) > 60) throw new HttpError(400, 'Keep the name under 60 letters.', 'long-title');
        return $title;
    }

    /** The file type from its first bytes, or null if it is not a song. */
    public static function sniff(string $head): ?string
    {
        if (str_starts_with($head, 'ID3')) return 'mp3';
        if (strlen($head) >= 2 && ord($head[0]) === 0xFF && (ord($head[1]) & 0xE0) === 0xE0) return 'mp3';
        if (substr($head, 4, 4) === 'ftyp') return 'm4a';
        if (str_starts_with($head, 'OggS')) return 'ogg';
        return null;
    }

    private function ensureDir(): void
    {
        if (!is_dir($this->dir) && !@mkdir($this->dir, 0755, true) && !is_dir($this->dir)) {
            throw new \RuntimeException('Cannot create ' . $this->dir);
        }
    }

    private function write(array $tracks): void
    {
        $this->ensureDir();
        $file = $this->dir . '/' . self::LIST_FILE;
        $tmp = $file . '.' . bin2hex(random_bytes(4)) . '.tmp';
        $json = json_encode(['tracks' => array_values($tracks)], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
        if (file_put_contents($tmp, $json) === false || !rename($tmp, $file)) {
            @unlink($tmp);
            throw new \RuntimeException('Cannot save the music list.');
        }
        @chmod($file, 0644);
    }

    /** Uploads given up on more than a day ago. */
    private function cleanOldParts(): void
    {
        foreach (glob($this->dir . '/.*.part') ?: [] as $file) {
            if (@filemtime($file) < time() - 86400) @unlink($file);
        }
    }
}
