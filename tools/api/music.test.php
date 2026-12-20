<?php
/* Music: admins upload songs in pieces, name them, reorder and remove them; players read the list.
   Loaded by test.php (uses its world(), req() and idToken()). */
declare(strict_types=1);

use PlayMona\Music;

echo "\nMusic\n";

function musicWorld(): array
{
    $dir = sys_get_temp_dir() . '/playmona-test-music-' . bin2hex(random_bytes(4));
    $w = world(true, ['music' => new Music($dir)]);
    $w['rtdb']->data['admins/user1'] = true;
    $w['musicDir'] = $dir;
    return $w;
}

function musicReq(array $w, string $method, string $path, array $opts = [])
{
    return $w['routes']->handle(req($method, $path, $opts + ['token' => idToken()]));
}

/** Uploads $bytes in pieces and adds it. Returns the reply to /add. */
function musicUpload(array $w, string $bytes, string $title = 'Game Night', string $kind = 'song', int $piece = 400)
{
    $upload = bin2hex(random_bytes(8));
    for ($at = 0; $at < strlen($bytes); $at += $piece) {
        $res = musicReq($w, 'POST', '/admin/music/piece', ['query' => ['upload' => $upload, 'offset' => (string) $at], 'raw' => substr($bytes, $at, $piece)]);
        eq(200, $res->status, 'piece at ' . $at);
    }
    return musicReq($w, 'POST', '/admin/music/add', ['json' => ['upload' => $upload, 'title' => $title, 'kind' => $kind]]);
}

function fakeMp3(int $size = 1000): string { return 'ID3' . str_repeat("\x00", $size - 3); }

test('music: players see the built-in song until an admin changes the list', function () {
    $w = musicWorld();
    $res = $w['routes']->handle(req('GET', '/music'));
    eq(200, $res->status);
    eq(1, count($res->body['tracks']));
    eq('assets/music/One_World_One_Game.mp3', $res->body['tracks'][0]['src']);
    eq(false, isset($res->body['tracks'][0]['bytes']), 'no sizes for players');
});

test('music: only admins can upload, add or save', function () {
    $w = musicWorld();
    $other = idToken(['sub' => 'bob', 'user_id' => 'bob']);
    eq(403, musicReq($w, 'GET', '/admin/music', ['token' => $other])->status);
    eq(403, musicReq($w, 'POST', '/admin/music/piece', ['token' => $other, 'query' => ['upload' => 'abcdefabcdef', 'offset' => '0'], 'raw' => 'ID3x'])->status);
    eq(403, musicReq($w, 'POST', '/admin/music/add', ['token' => $other, 'json' => ['upload' => 'abcdefabcdef', 'title' => 'x', 'kind' => 'song']])->status);
    eq(403, musicReq($w, 'POST', '/admin/music/save', ['token' => $other, 'json' => ['tracks' => []]])->status);
    eq(401, $w['routes']->handle(req('GET', '/admin/music'))->status);
});

test('music: a song sent in pieces is saved, listed after the built-in one, and served from uploads/music', function () {
    $w = musicWorld();
    $mp3 = fakeMp3(1000);
    $res = musicUpload($w, $mp3, '  Game   Night ', 'song');
    eq(200, $res->status);
    $tracks = $res->body['tracks'];
    eq(2, count($tracks));
    eq('Game Night', $tracks[1]['title'], 'spaces tidied');
    eq('song', $tracks[1]['kind']);
    eq(1000, $tracks[1]['bytes']);
    eq(1, preg_match('#^/uploads/music/[a-f0-9]{16}\.mp3$#', $tracks[1]['src']), 'src ' . $tracks[1]['src']);
    eq($mp3, file_get_contents($w['musicDir'] . '/' . basename($tracks[1]['src'])), 'same bytes');
    eq([], glob($w['musicDir'] . '/.*.part') ?: [], 'piece file is gone');
    eq(2, count($w['routes']->handle(req('GET', '/music'))->body['tracks']), 'players see it');
});

test('music: M4A and OGG are songs too; pictures, pages and empty uploads are refused', function () {
    $w = musicWorld();
    eq(200, musicUpload($w, "\x00\x00\x00\x20ftypM4A " . str_repeat('a', 100), 'Beat one', 'beat')->status);
    eq(200, musicUpload($w, 'OggS' . str_repeat('a', 100), 'Beat two', 'beat')->status);
    eq(200, musicUpload($w, "\xFF\xFB\x90\x00" . str_repeat('a', 100), 'No tag', 'song')->status);
    eq(415, musicUpload($w, '<?php echo 1; ?>' . str_repeat(' ', 50))->status);
    eq(415, musicUpload($w, "\x89PNG\r\n\x1a\n" . str_repeat('a', 50))->status);
    eq(400, musicReq($w, 'POST', '/admin/music/add', ['json' => ['upload' => 'abcdefabcdef1234', 'title' => 'x', 'kind' => 'song']])->status, 'nothing uploaded');
    eq(4, count(glob($w['musicDir'] . '/*') ?: []), 'three songs and the list, no rejected files');
});

test('music: bad names, kinds, ids, gaps and oversize pieces are refused', function () {
    $w = musicWorld();
    eq(400, musicUpload($w, fakeMp3(), '   ')->status, 'no name');
    eq(400, musicUpload($w, fakeMp3(), str_repeat('a', 61))->status, 'long name');
    eq(400, musicUpload($w, fakeMp3(), 'ok', 'rap')->status, 'bad kind');
    eq(400, musicReq($w, 'POST', '/admin/music/piece', ['query' => ['upload' => '../../etc', 'offset' => '0'], 'raw' => 'ID3'])->status);
    eq(400, musicReq($w, 'POST', '/admin/music/piece', ['query' => ['upload' => 'abcdefabcdef', 'offset' => '-1'], 'raw' => 'ID3'])->status);
    eq(200, musicReq($w, 'POST', '/admin/music/piece', ['query' => ['upload' => 'abcdefabcdef', 'offset' => '0'], 'raw' => 'ID3abc'])->status);
    eq(409, musicReq($w, 'POST', '/admin/music/piece', ['query' => ['upload' => 'abcdefabcdef', 'offset' => '100'], 'raw' => 'more'])->status, 'gap');
    eq(413, musicReq($w, 'POST', '/admin/music/piece', ['query' => ['upload' => 'abcdefabcdef', 'offset' => '6'], 'raw' => str_repeat('a', Music::PIECE_BYTES + 1)])->status);
});

test('music: saving reorders, renames, changes kind and deletes removed uploads', function () {
    $w = musicWorld();
    $a = musicUpload($w, fakeMp3(), 'Alpha')->body['tracks'][1];
    $b = musicUpload($w, fakeMp3(), 'Beta')->body['tracks'][2];
    $builtIn = $w['routes']->handle(req('GET', '/music'))->body['tracks'][0];
    $res = musicReq($w, 'POST', '/admin/music/save', ['json' => ['tracks' => [
        ['id' => $b['id'], 'title' => 'Beta Beat', 'kind' => 'beat'],
        ['id' => $builtIn['id']],
        ['id' => $b['id'], 'title' => 'twice'],
        ['id' => 'nope', 'title' => 'unknown'],
    ]]]);
    eq(200, $res->status);
    $t = $res->body['tracks'];
    eq(['Beta Beat', 'One World, One Game'], array_column($t, 'title'));
    eq('beat', $t[0]['kind']);
    eq(false, is_file($w['musicDir'] . '/' . basename($a['src'])), 'Alpha file deleted');
    eq(true, is_file($w['musicDir'] . '/' . basename($b['src'])), 'Beta file kept');
    eq(400, musicReq($w, 'POST', '/admin/music/save', ['json' => ['tracks' => [['id' => $b['id'], 'title' => '']]]])->status, 'empty name');
    // Removing everything leaves an empty list (not the built-in song again).
    eq([], musicReq($w, 'POST', '/admin/music/save', ['json' => ['tracks' => []]])->body['tracks']);
    eq([], $w['routes']->handle(req('GET', '/music'))->body['tracks']);
});
