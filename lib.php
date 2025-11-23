<?php
// lib.php - helpers for file-backed storage

function data_dir() { return __DIR__ . '/data'; }
function images_dir() { return __DIR__ . '/images'; }

function ensure_dirs() {
    $dirs = [data_dir(), images_dir(), images_dir() . '/profilephotos', images_dir() . '/posts'];
    foreach ($dirs as $d) if (!file_exists($d)) mkdir($d, 0777, true);
}

function next_id($prefix='id') {
    // use microtime + random to reduce collisions
    return $prefix . '_' . str_replace('.', '', microtime(true)) . '_' . substr(bin2hex(random_bytes(4)),0,8);
}

function append_json_line($file, $obj) {
    $fp = fopen($file, 'a');
    if (!$fp) return false;
    if (flock($fp, LOCK_EX)) {
        fwrite($fp, json_encode($obj, JSON_UNESCAPED_SLASHES) . "\n");
        fflush($fp);
        flock($fp, LOCK_UN);
    }
    fclose($fp);
    return true;
}

function read_json_lines($file) {
    if (!file_exists($file)) return [];
    $lines = file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    $out = [];
    foreach ($lines as $l) {
        $j = json_decode($l, true);
        if ($j) $out[] = $j;
    }
    return $out;
}

function write_json_lines($file, $objs) {
    $fp = fopen($file, 'w');
    if (!$fp) return false;
    if (flock($fp, LOCK_EX)) {
        foreach ($objs as $o) fwrite($fp, json_encode($o, JSON_UNESCAPED_SLASHES) . "\n");
        fflush($fp);
        flock($fp, LOCK_UN);
    }
    fclose($fp);
    return true;
}

function save_users_file() {
    // not used currently, kept for extension
}

function find_user_by_username($username) {
    $users = read_json_lines(data_dir() . '/users.txt');
    // iterate from end so latest entries override older ones
    for ($i = count($users) - 1; $i >= 0; $i--) {
        $u = $users[$i];
        if ($u['username'] === $username) return $u;
    }
    return null;
}

function update_user_record($newUser) {
    $file = data_dir() . '/users.txt';
    $users = read_json_lines($file);
    $found = false;
    for ($i = 0; $i < count($users); $i++) {
        if (isset($users[$i]['id']) && $users[$i]['id'] === $newUser['id']) {
            $users[$i] = $newUser;
            $found = true;
            break;
        }
    }
    if (!$found) $users[] = $newUser;
    return write_json_lines($file, $users);
}

function authenticate($username, $password) {
    $u = find_user_by_username($username);
    if (!$u) return null;
    if (password_verify($password, $u['passwordHash'])) return $u;
    return null;
}

ensure_dirs();

?>
