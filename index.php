<?php
require_once __DIR__ . '/lib.php';

session_start();

// Security: CSRF Token Generation
if (empty($_SESSION['csrf_token'])) {
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
}

function verify_csrf() {
    $token = $_POST['csrf_token'] ?? $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!hash_equals($_SESSION['csrf_token'], $token)) {
        header('HTTP/1.1 403 Forbidden');
        die('CSRF validation failed');
    }
}

$DATA_USERS = data_dir() . '/users.txt';
$DATA_POSTS = data_dir() . '/posts.txt';
$DATA_COMMENTS = data_dir() . '/comments.txt';
$DATA_DMS = data_dir() . '/dms.txt';
$DATA_GROUPS = data_dir() . '/groups.txt';
$DATA_GROUP_MESSAGES = data_dir() . '/group_messages.txt';

function current_user() {
    if (!isset($_SESSION['user'])) return null;
    return $_SESSION['user'];
}

// Simple router
$action = $_REQUEST['action'] ?? '';

if ($action === 'signup') {
    verify_csrf();
    $username = trim($_POST['username'] ?? '');
    $password = $_POST['password'] ?? '';
    if ($username === '' || $password === '') { header('Location: ./?err=missing'); exit; }
    if (find_user_by_username($username)) { header('Location: ./?err=exists'); exit; }
    $id = next_id('user');
    $user = ['id'=>$id, 'username'=>$username, 'passwordHash'=>password_hash($password, PASSWORD_DEFAULT), 'createdAt'=>date(DATE_ATOM)];
    append_json_line($DATA_USERS, $user);
    session_regenerate_id(true); // Security: Prevent session fixation
    $_SESSION['user'] = $user;
    header('Location: ./'); exit;
}

if ($action === 'login') {
    verify_csrf();
    $username = trim($_POST['username'] ?? '');
    $password = $_POST['password'] ?? '';
    $u = authenticate($username, $password);
    if (!$u) { header('Location: ./?err=badcreds'); exit; }
  // update lastOnline and persist
  $u['lastOnline'] = date(DATE_ATOM);
  update_user_record($u);
  session_regenerate_id(true); // Security: Prevent session fixation
  $_SESSION['user'] = $u;
    // redirect with flag so client can show success notification
    header('Location: ./?just=login_ok'); exit;
}

if ($action === 'logout') { 
    // Logout might be a GET link, but ideally should be POST. For now, we'll allow GET but it's less secure against CSRF. 
    // Given the structure, we'll keep it simple but clear session.
    session_destroy(); 
    header('Location: ./?just=logout_ok'); exit; 
}

if ($action === 'upload_profile' && current_user()) {
    verify_csrf();
    $uid = current_user()['id'];
    if (isset($_FILES['avatar']) && $_FILES['avatar']['error'] === UPLOAD_ERR_OK) {
        $check = getimagesize($_FILES['avatar']['tmp_name']);
        if ($check !== false) {
            $mime = $check['mime'];
        $allowed = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
        if (in_array($mime, $allowed)) {
            $ext = pathinfo($_FILES['avatar']['name'], PATHINFO_EXTENSION);
            // double check extension matches mime roughly to avoid confusion, but rely on mime
            $dest = images_dir() . '/profilephotos/' . $uid . '.' . $ext;
            move_uploaded_file($_FILES['avatar']['tmp_name'], $dest);
        }
        }
    }
  // update lastOnline
  $u = current_user();
  $u['lastOnline'] = date(DATE_ATOM);
  update_user_record($u);
  $_SESSION['user'] = $u;
  header('Location: ./'); exit;
}

if ($action === 'create_post' && current_user()) {
    verify_csrf();
    $text = trim($_POST['text'] ?? '');
    $postId = next_id('post');
    $imagePath = null;
    if (isset($_FILES['image']) && $_FILES['image']['error'] === UPLOAD_ERR_OK) {
        $check = getimagesize($_FILES['image']['tmp_name']);
        if ($check !== false) {
            $mime = $check['mime'];
            $allowed = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
            if (in_array($mime, $allowed)) {
                $ext = pathinfo($_FILES['image']['name'], PATHINFO_EXTENSION);
                $dest = images_dir() . '/posts/' . $postId . '.' . $ext;
                move_uploaded_file($_FILES['image']['tmp_name'], $dest);
                $imagePath = 'images/posts/' . $postId . '.' . $ext;
            }
        }
    }
    $user = current_user();
    $post = ['id'=>$postId, 'userId'=>$user['id'], 'username'=>$user['username'], 'text'=>$text, 'imagePath'=>$imagePath, 'createdAt'=>date(DATE_ATOM), 'likes'=>0];
    append_json_line($DATA_POSTS, $post);
    // update lastOnline
    $user['lastOnline'] = date(DATE_ATOM);
    update_user_record($user);
    $_SESSION['user'] = $user;
    header('Location: ./'); exit;
}

// AJAX: like a post (toggle like)
if ($action === 'like' && current_user()) {
  verify_csrf();
  $postId = $_POST['postId'] ?? '';
  $posts = read_json_lines($DATA_POSTS);
  $changed = false; $newLikes = 0; $liked = false;
  $uid = current_user()['id'];
  
  for ($i=0;$i<count($posts);$i++){
    if (isset($posts[$i]['id']) && $posts[$i]['id'] === $postId) {
      $likedBy = isset($posts[$i]['likedBy']) ? $posts[$i]['likedBy'] : [];
      if (in_array($uid, $likedBy)) {
        // unlike
        $likedBy = array_values(array_diff($likedBy, [$uid]));
        $liked = false;
      } else {
        // like
        $likedBy[] = $uid;
        $liked = true;
      }
      $posts[$i]['likedBy'] = $likedBy;
      $posts[$i]['likes'] = count($likedBy);
      $newLikes = $posts[$i]['likes'];
      $changed = true; break;
    }
  }
  if ($changed) write_json_lines($DATA_POSTS, $posts);
  header('Content-Type: application/json'); echo json_encode(['ok'=>$changed,'likes'=>$newLikes, 'liked'=>$liked]); exit;
}

if ($action === 'comment' && current_user()) {
    verify_csrf();
    $postId = $_POST['postId'] ?? '';
    $text = trim($_POST['text'] ?? '');
    $c = ['id'=>next_id('comment'), 'postId'=>$postId, 'userId'=>current_user()['id'], 'username'=>current_user()['username'], 'text'=>$text, 'createdAt'=>date(DATE_ATOM)];
    append_json_line($DATA_COMMENTS, $c);
  // update lastOnline
  $u = current_user(); $u['lastOnline'] = date(DATE_ATOM); update_user_record($u); $_SESSION['user'] = $u;
    header('Location: ./'); exit;
}

if ($action === 'dm' && current_user()) {
    verify_csrf();
    $to = $_POST['to'] ?? '';
    $text = trim($_POST['text'] ?? '');
    $toUser = find_user_by_username($to);
    if ($toUser) {
        // notify flag starts at 0 so recipients get one notification
        $dm = ['id'=>next_id('dm'), 'fromId'=>current_user()['id'], 'toId'=>$toUser['id'], 'fromUsername'=>current_user()['username'], 'toUsername'=>$toUser['username'], 'text'=>$text, 'createdAt'=>date(DATE_ATOM), 'notify'=>0];
        append_json_line($DATA_DMS, $dm);
    }
  // update lastOnline
  $u = current_user(); $u['lastOnline'] = date(DATE_ATOM); update_user_record($u); $_SESSION['user'] = $u;
    header('Location: ./'); exit;
}

// AJAX: delete post (author only)
if ($action === 'delete_post' && current_user()) {
  verify_csrf();
  header('Content-Type: application/json');
  $id = $_POST['id'] ?? '';
  $posts = read_json_lines($DATA_POSTS);
  $foundIndex = null;
  for ($i=0;$i<count($posts);$i++) { if ($posts[$i]['id'] === $id) { $foundIndex = $i; break; } }
  
  if ($foundIndex !== null) {
    if ($posts[$foundIndex]['userId'] === current_user()['id']) {
      // if image exists, delete it
      if (!empty($posts[$foundIndex]['imagePath'])) {
        $img = __DIR__ . '/' . $posts[$foundIndex]['imagePath'];
        if (file_exists($img)) unlink($img);
      }
      array_splice($posts, $foundIndex, 1);
      write_json_lines($DATA_POSTS, $posts);
      echo json_encode(['ok'=>true]); exit;
    }
  }
  echo json_encode(['ok'=>false, 'error'=>'not_allowed']); exit;
}

// AJAX: delete dm (author only)
if ($action === 'delete_dm' && current_user()) {
  verify_csrf();
  header('Content-Type: application/json');
  $id = $_POST['id'] ?? '';
  $dms = read_json_lines($DATA_DMS);
  $foundIndex = null;
  for ($i=0;$i<count($dms);$i++) { if ($dms[$i]['id'] === $id) { $foundIndex = $i; break; } }
  
  if ($foundIndex !== null) {
    if ($dms[$foundIndex]['fromId'] === current_user()['id']) {
      array_splice($dms, $foundIndex, 1);
      write_json_lines($DATA_DMS, $dms);
      echo json_encode(['ok'=>true]); exit;
    }
  }
  echo json_encode(['ok'=>false, 'error'=>'not_allowed']); exit;
}

// AJAX: delete group message (author or group admin)
if ($action === 'delete_group_message' && current_user()) {
  verify_csrf();
  header('Content-Type: application/json');
  $id = $_POST['id'] ?? '';
  $msgs = read_json_lines($DATA_GROUP_MESSAGES);
  $foundIndex = null;
  for ($i=0;$i<count($msgs);$i++) { if ($msgs[$i]['id'] === $id) { $foundIndex = $i; break; } }
  
  if ($foundIndex !== null) {
    $msg = $msgs[$foundIndex];
    $canDelete = false;
    $uid = current_user()['id'];
    
    if ($msg['userId'] === $uid) {
      $canDelete = true;
    } else {
      // check if user is admin of the group
      $groups = read_json_lines($DATA_GROUPS);
      foreach ($groups as $g) {
        if ($g['id'] === $msg['groupId']) {
          if (in_array($uid, $g['admins'])) $canDelete = true;
          break;
        }
      }
    }
    
    if ($canDelete) {
      array_splice($msgs, $foundIndex, 1);
      write_json_lines($DATA_GROUP_MESSAGES, $msgs);
      echo json_encode(['ok'=>true]); exit;
    }
  }
  echo json_encode(['ok'=>false, 'error'=>'not_allowed']); exit;
}

// AJAX: delete comment (author or post author)
if ($action === 'delete_comment' && current_user()) {
  verify_csrf();
  header('Content-Type: application/json');
  $id = $_POST['id'] ?? '';
  $comments = read_json_lines($DATA_COMMENTS);
  $foundIndex = null;
  for ($i=0;$i<count($comments);$i++) { if ($comments[$i]['id'] === $id) { $foundIndex = $i; break; } }
  
  if ($foundIndex !== null) {
    $c = $comments[$foundIndex];
    $uid = current_user()['id'];
    $canDelete = false;
    if ($c['userId'] === $uid) $canDelete = true;
    else {
      // check if user is post author
      $posts = read_json_lines($DATA_POSTS);
      foreach ($posts as $p) {
        if ($p['id'] === $c['postId'] && $p['userId'] === $uid) {
          $canDelete = true; break;
        }
      }
    }
    
    if ($canDelete) {
      array_splice($comments, $foundIndex, 1);
      write_json_lines($DATA_COMMENTS, $comments);
      echo json_encode(['ok'=>true]); exit;
    }
  }
  echo json_encode(['ok'=>false, 'error'=>'not_allowed']); exit;
}


// AJAX: check username availability
if ($action === 'check_username') {
  header('Content-Type: application/json');
  $q = trim($_GET['username'] ?? '');
  $exists = find_user_by_username($q) ? true : false;
  echo json_encode(['exists' => $exists]);
  exit;
}

// AJAX: check group name availability (must not match existing group name or username)
if ($action === 'check_group_name') {
  header('Content-Type: application/json');
  $q = trim($_GET['name'] ?? '');
  $exists = false;
  if ($q !== '') {
    // check users
    if (find_user_by_username($q)) $exists = true;
    // check groups
    $groups = read_json_lines($DATA_GROUPS);
    foreach ($groups as $g) { if (isset($g['name']) && strcasecmp($g['name'], $q) === 0) { $exists = true; break; } }
  }
  echo json_encode(['exists' => $exists]);
  exit;
}

// AJAX: create group (POST)
if ($action === 'create_group' && current_user()) {
  verify_csrf();
  $name = trim($_POST['name'] ?? '');
  if ($name === '') { header('Location: ./?err=missing_group_name'); exit; }
  // ensure unique vs users and groups
  if (find_user_by_username($name)) { header('Location: ./?err=group_name_taken'); exit; }
  $groups = read_json_lines($DATA_GROUPS);
  foreach ($groups as $g) { if (isset($g['name']) && strcasecmp($g['name'],$name)===0) { header('Location: ./?err=group_name_taken'); exit; } }
  $gid = next_id('group');
  $me = current_user();
  $group = ['id'=>$gid,'name'=>$name,'admins'=>[$me['id']],'members'=>[$me['id']],'createdAt'=>date(DATE_ATOM)];
  append_json_line($DATA_GROUPS, $group);
  header('Location: ./?just=group_created'); exit;
}

// AJAX: send a group message (POST) -> returns JSON
if ($action === 'group_message' && current_user()) {
  verify_csrf();
  header('Content-Type: application/json');
  $groupId = $_POST['groupId'] ?? '';
  $text = trim($_POST['text'] ?? '');
  if ($groupId === '' || $text === '') { echo json_encode(['ok'=>false,'error'=>'missing']); exit; }
  $groups = read_json_lines($DATA_GROUPS);
  $found = null; $isMember = false;
  foreach ($groups as $g) { if (isset($g['id']) && $g['id'] === $groupId) { $found = $g; break; } }
  if (!$found) { echo json_encode(['ok'=>false,'error'=>'group_not_found']); exit; }
  $me = current_user();
  if (!in_array($me['id'], $found['members'])) { echo json_encode(['ok'=>false,'error'=>'not_member']); exit; }
  $msg = ['id'=>next_id('gmsg'),'groupId'=>$groupId,'userId'=>$me['id'],'username'=>$me['username'],'text'=>$text,'createdAt'=>date(DATE_ATOM)];
  append_json_line($DATA_GROUP_MESSAGES, $msg);
  // update lastOnline
  $me['lastOnline'] = date(DATE_ATOM); update_user_record($me); $_SESSION['user'] = $me;
  echo json_encode(['ok'=>true,'msg'=>$msg]); exit;
}

// AJAX: get group messages (returns all messages for a group, optionally since a timestamp)
if ($action === 'get_group_messages') {
  header('Content-Type: application/json');
  $groupId = $_GET['groupId'] ?? '';
  $since = $_GET['since'] ?? null;
  $msgs = read_json_lines($DATA_GROUP_MESSAGES);
  $out = [];
  $sinceTs = $since ? strtotime($since) : 0;
  foreach ($msgs as $m) {
    if (isset($m['groupId']) && $m['groupId'] === $groupId) {
      if (!$since || (isset($m['createdAt']) && strtotime($m['createdAt']) > $sinceTs)) {
        $out[] = $m;
      }
    }
  }
  echo json_encode($out); exit;
}

// AJAX: rename group (admin only)
if ($action === 'rename_group' && current_user()) {
  verify_csrf();
  header('Content-Type: application/json');
  $groupId = $_POST['groupId'] ?? ''; $newName = trim($_POST['name'] ?? '');
  if ($groupId===''||$newName==='') { echo json_encode(['ok'=>false,'error'=>'missing']); exit; }
  $groups = read_json_lines($DATA_GROUPS);
  $foundIndex = null;
  for ($i=0;$i<count($groups);$i++){ if (isset($groups[$i]['id']) && $groups[$i]['id']===$groupId) { $foundIndex = $i; break; } }
  if ($foundIndex===null) { echo json_encode(['ok'=>false,'error'=>'not_found']); exit; }
  $g = $groups[$foundIndex];
  $me = current_user();
  if (!in_array($me['id'],$g['admins'])) { echo json_encode(['ok'=>false,'error'=>'not_admin']); exit; }
  // ensure unique
  if (find_user_by_username($newName)) { echo json_encode(['ok'=>false,'error'=>'name_conflict']); exit; }
  foreach ($groups as $gg) if (isset($gg['name']) && strcasecmp($gg['name'],$newName)===0) { echo json_encode(['ok'=>false,'error'=>'name_conflict']); exit; }
  $groups[$foundIndex]['name'] = $newName;
  write_json_lines($DATA_GROUPS, $groups);
  echo json_encode(['ok'=>true]); exit;
}

// AJAX: add member (admin only)
if ($action === 'add_member' && current_user()) {
  verify_csrf();
  header('Content-Type: application/json');
  $groupId = $_POST['groupId'] ?? ''; $username = trim($_POST['username'] ?? '');
  if ($groupId===''||$username==='') { echo json_encode(['ok'=>false,'error'=>'missing']); exit; }
  $u = find_user_by_username($username); if (!$u) { echo json_encode(['ok'=>false,'error'=>'no_user']); exit; }
  $groups = read_json_lines($DATA_GROUPS);
  $foundIndex = null;
  for ($i=0;$i<count($groups);$i++){ if (isset($groups[$i]['id']) && $groups[$i]['id']===$groupId) { $foundIndex = $i; break; } }
  if ($foundIndex===null) { echo json_encode(['ok'=>false,'error'=>'not_found']); exit; }
  $g = $groups[$foundIndex]; $me = current_user(); if (!in_array($me['id'],$g['admins'])) { echo json_encode(['ok'=>false,'error'=>'not_admin']); exit; }
  if (!in_array($u['id'],$g['members'])) $groups[$foundIndex]['members'][] = $u['id'];
  write_json_lines($DATA_GROUPS, $groups);
  echo json_encode(['ok'=>true]); exit;
}

// AJAX: remove member (admin only)
if ($action === 'remove_member' && current_user()) {
  verify_csrf();
  header('Content-Type: application/json');
  $groupId = $_POST['groupId'] ?? ''; $username = trim($_POST['username'] ?? '');
  if ($groupId===''||$username==='') { echo json_encode(['ok'=>false,'error'=>'missing']); exit; }
  $u = find_user_by_username($username); if (!$u) { echo json_encode(['ok'=>false,'error'=>'no_user']); exit; }
  $groups = read_json_lines($DATA_GROUPS);
  $foundIndex = null;
  for ($i=0;$i<count($groups);$i++){ if (isset($groups[$i]['id']) && $groups[$i]['id']===$groupId) { $foundIndex = $i; break; } }
  if ($foundIndex===null) { echo json_encode(['ok'=>false,'error'=>'not_found']); exit; }
  $g = $groups[$foundIndex]; $me = current_user(); if (!in_array($me['id'],$g['admins'])) { echo json_encode(['ok'=>false,'error'=>'not_admin']); exit; }
  $groups[$foundIndex]['members'] = array_values(array_filter($groups[$foundIndex]['members'], function($mid) use ($u){ return $mid !== $u['id']; }));
  // also remove from admins if present
  $groups[$foundIndex]['admins'] = array_values(array_filter($groups[$foundIndex]['admins'], function($aid) use ($u){ return $aid !== $u['id']; }));
  // if no members remain, delete the group entirely
  if (count($groups[$foundIndex]['members']) === 0) {
    array_splice($groups, $foundIndex, 1);
  }
  write_json_lines($DATA_GROUPS, $groups);
  echo json_encode(['ok'=>true]); exit;
}

// AJAX: set admins (admin only) - accepts 'usernames' as comma-separated or array of usernames
if ($action === 'set_admins' && current_user()) {
  verify_csrf();
  header('Content-Type: application/json');
  $groupId = $_POST['groupId'] ?? ''; if ($groupId === '') { echo json_encode(['ok'=>false,'error'=>'missing']); exit; }
  $usernames = [];
  if (isset($_POST['usernames'])) {
    if (is_array($_POST['usernames'])) $usernames = $_POST['usernames'];
    else $usernames = array_filter(array_map('trim', explode(',', $_POST['usernames'])));
  }
  $groups = read_json_lines($DATA_GROUPS);
  $foundIndex = null;
  for ($i=0;$i<count($groups);$i++){ if (isset($groups[$i]['id']) && $groups[$i]['id']===$groupId) { $foundIndex = $i; break; } }
  if ($foundIndex===null) { echo json_encode(['ok'=>false,'error'=>'not_found']); exit; }
  $g = $groups[$foundIndex]; $me = current_user(); if (!in_array($me['id'],$g['admins'])) { echo json_encode(['ok'=>false,'error'=>'not_admin']); exit; }
  // map usernames to user ids, only include those who are current members
  $allUsers = read_json_lines($DATA_USERS);
  $nameToId = []; foreach ($allUsers as $u) { if (isset($u['username'])) $nameToId[$u['username']] = $u['id']; }
  $newAdmins = [];
  foreach ($usernames as $un){ if (isset($nameToId[$un]) && in_array($nameToId[$un], $groups[$foundIndex]['members'])) { $newAdmins[] = $nameToId[$un]; } }
  // ensure at least one admin remains (cannot remove all admins)
  if (count($newAdmins) === 0) { echo json_encode(['ok'=>false,'error'=>'no_admins']); exit; }
  $groups[$foundIndex]['admins'] = array_values(array_unique($newAdmins));
  write_json_lines($DATA_GROUPS, $groups);
  echo json_encode(['ok'=>true,'admins'=>$groups[$foundIndex]['admins']]); exit;
}

// AJAX: leave group (member)
if ($action === 'leave_group' && current_user()) {
  verify_csrf();
  header('Content-Type: application/json');
  $groupId = $_POST['groupId'] ?? '';
  if ($groupId==='') { echo json_encode(['ok'=>false,'error'=>'missing']); exit; }
  $groups = read_json_lines($DATA_GROUPS);
  $foundIndex = null; for ($i=0;$i<count($groups);$i++){ if (isset($groups[$i]['id']) && $groups[$i]['id']===$groupId){ $foundIndex=$i; break; } }
  if ($foundIndex===null) { echo json_encode(['ok'=>false,'error'=>'not_found']); exit; }
  $me = current_user();
  $groups[$foundIndex]['members'] = array_values(array_filter($groups[$foundIndex]['members'], function($mid) use ($me){ return $mid !== $me['id']; }));
  $groups[$foundIndex]['admins'] = array_values(array_filter($groups[$foundIndex]['admins'], function($aid) use ($me){ return $aid !== $me['id']; }));
  // if the group now has zero members, delete it
  if (count($groups[$foundIndex]['members']) === 0) {
    array_splice($groups, $foundIndex, 1);
  }
  write_json_lines($DATA_GROUPS, $groups);
  echo json_encode(['ok'=>true]); exit;
}

// AJAX: set notify flag for a dm id (POST)
if ($action === 'set_notify' && current_user()) {
  verify_csrf();
  // debug: log set_notify request and session
  try {
    $logLine = date(DATE_ATOM) . " set_notify called by " . (current_user()['username'] ?? 'guest') . " (id=" . (current_user()['id'] ?? 'none') . ") from " . ($_SERVER['REMOTE_ADDR'] ?? 'unknown') . "\n";
    file_put_contents(__DIR__ . '/php_server.log', $logLine, FILE_APPEND);
  } catch(Throwable $e) {}
  // support multiple ids via POST 'ids' (comma-separated or array) or single 'id'
  $ids = [];
  if (isset($_POST['ids'])) {
    if (is_array($_POST['ids'])) $ids = $_POST['ids'];
    else $ids = array_filter(array_map('trim', explode(',', $_POST['ids'])));
  } else {
    $id = $_POST['id'] ?? '';
    if ($id !== '') $ids = [$id];
  }
  $dms = read_json_lines($DATA_DMS);
  $changed = false;
  if (count($ids) > 0) {
    for ($i=0;$i<count($dms);$i++){
      if (isset($dms[$i]['id']) && in_array($dms[$i]['id'], $ids)) {
        $dms[$i]['notify'] = 1; $changed = true;
      }
    }
  }
  if ($changed) write_json_lines($DATA_DMS, $dms);
  header('Content-Type: application/json'); echo json_encode(['ok'=>$changed]); exit;
}

// AJAX: poll endpoint returns dms (notify==0) for current user and simple post count
if ($action === 'poll') {
  // debug: log poll request and session
  try {
    $cu = current_user();
    $logLine = date(DATE_ATOM) . " poll called by " . ($cu['username'] ?? 'guest') . " (id=" . ($cu['id'] ?? 'none') . ") from " . ($_SERVER['REMOTE_ADDR'] ?? 'unknown') . "\n";
    file_put_contents(__DIR__ . '/php_server.log', $logLine, FILE_APPEND);
  } catch(Throwable $e) {}
  header('Content-Type: application/json');
  $out = ['postsCount'=>count(read_json_lines($DATA_POSTS)), 'dms'=>[], 'users'=>[], 'groups'=>[], 'currentUserId' => current_user()['id'] ?? null];
  // support incremental updates: client can pass ?since=ISO_TIMESTAMP to get new posts/comments
  $since = isset($_GET['since']) ? $_GET['since'] : null;
  $out['newPosts'] = [];
  $out['newComments'] = [];
  if (current_user()) {
    $uid = current_user()['id'];
    $dms = read_json_lines($DATA_DMS);
    foreach ($dms as $dm) {
      if (isset($dm['toId']) && $dm['toId'] === $uid && (!isset($dm['notify']) || $dm['notify']==0)) {
        $out['dms'][] = $dm;
      }
    }
  }
  // include lightweight user presence list so client can refresh People menu
  $allUsers = read_json_lines($DATA_USERS);
  foreach ($allUsers as $u) {
    $avatar = user_avatar_url($u);
    $out['users'][] = [
      'id' => $u['id'] ?? null,
      'username' => $u['username'] ?? null,
      'lastOnline' => $u['lastOnline'] ?? null,
      'avatar' => $avatar ? ('images/profilephotos/' . $avatar) : null
    ];
  }
  // include groups metadata (id, name, members, admins)
  $allGroups = [];
  try { $allGroups = read_json_lines($DATA_GROUPS); } catch(Throwable $e) { $allGroups = []; }
  foreach ($allGroups as $g) {
    $out['groups'][] = [ 'id' => $g['id'] ?? null, 'name' => $g['name'] ?? null, 'members' => $g['members'] ?? [], 'admins' => $g['admins'] ?? [] ];
  }
  // if 'since' given, include new posts/comments after that time
  if ($since) {
    $sinceTs = strtotime($since);
    if ($sinceTs !== false) {
      $allPosts = read_json_lines($DATA_POSTS);
      foreach ($allPosts as $p) {
        if (isset($p['createdAt']) && strtotime($p['createdAt']) > $sinceTs) $out['newPosts'][] = $p;
      }
      $allComments = read_json_lines($DATA_COMMENTS);
      foreach ($allComments as $c) {
        if (isset($c['createdAt']) && strtotime($c['createdAt']) > $sinceTs) $out['newComments'][] = $c;
      }
    }
  }
  // debug: log how many items we're returning for this poll
  try {
    $cu = current_user();
    $logLine = date(DATE_ATOM) . " poll returning dms=" . count($out['dms']) . ", newPosts=" . count($out['newPosts']) . ", newComments=" . count($out['newComments']) . " for " . ($cu['username'] ?? 'guest') . "\n";
    file_put_contents(__DIR__ . '/php_server.log', $logLine, FILE_APPEND);
  } catch(Throwable $e) {}
  echo json_encode($out);
  exit;
}

// support viewing a user's page
$view = $_GET['view'] ?? '';
if ($view === 'user' && isset($_GET['username'])) {
  $viewUser = find_user_by_username($_GET['username']);
  if (!$viewUser) {
    header('Location: ./'); exit;
  }
  $userPosts = array_filter(read_json_lines($DATA_POSTS), function($p) use ($viewUser) { return $p['userId'] === $viewUser['id']; });
  // render simple user page
  ?><!doctype html><html><head><meta charset="utf-8"><title><?=htmlspecialchars($viewUser['username'])?></title></head><body style="background:#071428;color:#e6eef8;font-family:system-ui;padding:16px"><a href="./">← back</a>
  <h2><?=htmlspecialchars($viewUser['username'])?></h2>
  <div>Last online: <?=htmlspecialchars($viewUser['lastOnline'] ?? 'never')?></div>
  <h3>Posts</h3>
  <?php foreach ($userPosts as $p): ?>
    <div style="border-top:1px solid #123;padding-top:8px;margin-top:8px">
    <div><?=nl2br(htmlspecialchars($p['text']))?></div>
    <?php if ($p['imagePath']): ?><div><img src="<?=htmlspecialchars($p['imagePath'])?>" style="max-width:400px"></div><?php endif; ?>
    </div>
  <?php endforeach; ?>
  </body></html><?php
  exit;
}

// Render UI
$users = read_json_lines($DATA_USERS);
$posts = array_reverse(read_json_lines($DATA_POSTS));
$comments = read_json_lines($DATA_COMMENTS);
$dms = read_json_lines($DATA_DMS);

function user_avatar_url($user) {
    $base = images_dir() . '/profilephotos/';
    $files = glob($base . $user['id'] . '.*');
    if ($files && count($files)>0) return basename($files[0]);
    return null;
}

?><!doctype html>
<html>
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="csrf-token" content="<?=htmlspecialchars($_SESSION['csrf_token'])?>">
  <title>Azcord</title>
  <link rel="stylesheet" href="assets/style.css">
</head>
<body>
  <div class="app">
    <!-- sliding left users menu (hidden by default) -->
    <nav class="left-menu" aria-hidden="true">
      <div class="left-menu-inner">
        <div class="card"><strong>People</strong></div>
        <?php foreach ($users as $u): ?>
          <?php $isOnline = isset($u['lastOnline']) && (strtotime($u['lastOnline']) > time() - 300); /* online if active within 5 minutes */ ?>
          <div class="user-row">
            <div class="avatar-small"><?php $av=user_avatar_url($u); if($av): ?><img loading="lazy" alt="<?=htmlspecialchars($u['username'])?>'s avatar" src="images/profilephotos/<?=htmlspecialchars($av)?>"><?php endif;?></div>
            <div class="user-meta"><a href="?view=user&username=<?=urlencode($u['username'])?>"><?=htmlspecialchars($u['username'])?></a>
              <div class="status">
                <?php if ($isOnline): ?>
                  <span class="badge online">Online</span>
                <?php else: ?>
                  <span class="badge offline">Last: <?=htmlspecialchars(date('Y-m-d H:i', strtotime($u['lastOnline'] ?? '1970-01-01 00:00')))?></span>
                <?php endif; ?>
              </div>
            </div>
          </div>
        <?php endforeach; ?>
      </div>
    </nav>
    <div class="main">
      <div class="header" role="banner">
        <div class="mobile-actions" style="display:flex;align-items:center;gap:8px">
          <?php if (current_user()): ?><button class="menu-btn left-menu-toggle" aria-label="Open channels">☰</button><?php endif; ?>
        </div>
        <div class="brand"><strong>Azcord</strong> <span class="muted">— demo</span></div>
  <div class="muted">
    <?php if (current_user()): ?><button class="menu-btn dm-toggle" aria-label="Open DMs">✉</button><?php endif; ?>
  </div>
      </div>

      <div class="chat">
        <div class="messages">
          <?php if (!current_user()): ?>
            <!-- Minimal focused login screen for guests (or signup if requested) -->
            <div class="login-screen">
              <div class="login-card card">
                <?php if (isset($_GET['signup'])): ?>
                  <h2>Create account</h2>
                  <form method="post" action="?action=signup" class="login-form">
                    <input type="hidden" name="csrf_token" value="<?=htmlspecialchars($_SESSION['csrf_token'])?>">
                    <input class="input" name="username" placeholder="Choose a username" required autocomplete="username">
                    <input class="input" type="password" name="password" placeholder="Choose a password" required autocomplete="new-password">
                    <button class="btn">Sign up</button>
                  </form>
                  <div class="signup-note muted">Already have an account? <a href="./">Login</a></div>
                <?php else: ?>
                  <h2>Welcome back</h2>
                  <form method="post" action="?action=login" class="login-form" autocomplete="on">
                    <input type="hidden" name="csrf_token" value="<?=htmlspecialchars($_SESSION['csrf_token'])?>">
                    <input class="input" name="username" placeholder="Username" required autocomplete="username">
                    <input class="input" type="password" name="password" placeholder="Password" required autocomplete="current-password">
                    <button class="btn">Login</button>
                  </form>
                  <div class="signup-note muted">Don't have an account? <a href="?signup=1">Sign Up now</a></div>
                <?php endif; ?>
              </div>
            </div>
          <?php else: ?>
            <div class="card">
              <div style="display:flex;align-items:center;gap:12px">
                <div class="avatar"><?php $av=user_avatar_url(current_user()); if($av): ?><img loading="lazy" alt="<?=htmlspecialchars(current_user()['username'])?>'s avatar" src="images/profilephotos/<?=htmlspecialchars($av)?>"><?php endif;?></div>
                <div>
                  <div style="font-weight:700"><?=htmlspecialchars(current_user()['username'])?></div>
                </div>
              </div>
              <div style="margin-top:10px;display:flex;gap:8px">
                <form method="post" action="?action=upload_profile" enctype="multipart/form-data">
                  <input type="hidden" name="csrf_token" value="<?=htmlspecialchars($_SESSION['csrf_token'])?>">
                  <label class="btn secondary" for="avatar_input">Choose avatar</label>
                  <input id="avatar_input" name="avatar" type="file" class="sr-only">
                  <button class="btn">Upload</button>
                  <div class="file-preview" aria-hidden="true"></div>
                </form>
                <form method="post" action="?action=logout"><button class="btn" style="background:#2b2f36">Logout</button></form>
              </div>
            </div>

            <div class="card" style="margin-top:12px">
              <h4>Create post</h4>
              <form method="post" action="?action=create_post" enctype="multipart/form-data">
                <input type="hidden" name="csrf_token" value="<?=htmlspecialchars($_SESSION['csrf_token'])?>">
                <textarea name="text" class="input" placeholder="Share something..."></textarea><br>
                <label class="btn secondary" for="post_image_input">Attach image</label>
                <input id="post_image_input" type="file" name="image" class="sr-only">
                <div class="file-preview" aria-hidden="true"></div>
                <button class="btn">Post</button>
              </form>
            </div>
          <?php endif; ?>
          


          <?php if (current_user()): ?>
            <div style="height:14px"></div>
            <?php foreach ($posts as $p): ?>
              <div class="post" data-id="<?=htmlspecialchars($p['id'])?>">
                <div class="meta">
                  <div class="avatar"><?php $u=find_user_by_username($p['username']); $av = $u?user_avatar_url($u):null; if($av): ?><img loading="lazy" alt="<?=htmlspecialchars($p['username'])?>'s avatar" src="images/profilephotos/<?=htmlspecialchars($av)?>"><?php endif;?></div>
                  <div style="flex:1">
                    <a href="?view=user&username=<?=urlencode($p['username'])?>" style="color:inherit;text-decoration:none"><strong><?=htmlspecialchars($p['username'])?></strong></a>
                    <div class="muted small" data-ts="<?=htmlspecialchars($p['createdAt'])?>"><?=htmlspecialchars($p['createdAt'])?></div>
                  </div>
                  <?php if (current_user()['id'] === $p['userId']): ?>
                    <button class="delete-btn post-delete-btn" title="Delete post">🗑</button>
                  <?php endif; ?>
                </div>
                <div><?=nl2br(htmlspecialchars($p['text']))?></div>
                <?php if ($p['imagePath']): ?><img loading="lazy" alt="post image" src="<?=htmlspecialchars($p['imagePath'])?>"><?php endif; ?>
                <div style="margin-top:8px;display:flex;gap:8px;align-items:center">
                  <form method="post" action="?action=comment" style="display:flex;gap:8px;flex:1">
                    <input type="hidden" name="csrf_token" value="<?=htmlspecialchars($_SESSION['csrf_token'])?>">
                    <input type="hidden" name="postId" value="<?=htmlspecialchars($p['id'])?>">
                    <input name="text" class="input" placeholder="Add a comment">
                    <button class="btn">Comment</button>
                  </form>
                  <div style="display:flex;gap:8px;align-items:center">
                  <button class="btn secondary like-btn" data-post-id="<?=htmlspecialchars($p['id'])?>">♡</button>
                  <div class="like-count muted"><?=htmlspecialchars($p['likes'] ?? 0)?></div>
                </div>
              </div>
              <?php foreach ($comments as $c) if ($c['postId']===$p['id']): ?>
                <div class="comment-row" style="margin-top:8px;display:flex;justify-content:space-between;align-items:flex-start">
                  <div class="muted small"><strong><?=htmlspecialchars($c['username'])?></strong>: <?=htmlspecialchars($c['text'])?> <span class="muted-2" data-ts="<?=htmlspecialchars($c['createdAt'])?>"><?=htmlspecialchars($c['createdAt'])?></span></div>
                  <?php if (current_user()['id'] === $c['userId'] || current_user()['id'] === $p['userId']): ?>
                    <button class="delete-btn comment-delete-btn" data-id="<?=htmlspecialchars($c['id'])?>" title="Delete comment">✕</button>
                  <?php endif; ?>
                </div>
              <?php endif; ?>
            </div>
          <?php endforeach; ?>
          <?php endif; ?>
        </div>
      </div>
      <?php if (current_user()): ?>
      <div class="composer">
        <div class="muted">Azcord • Simple demo</div>
      </div>
      <?php endif; ?>
    </div>
  <div class="right" role="complementary" aria-label="Direct messages">
      <div class="dm-panel">
        <div class="dm-header">
          <h4>Direct Messages</h4>
        </div>
        <div class="dm-list">
          <?php foreach ($dms as $dm) if (current_user() && ($dm['fromId']===current_user()['id']||$dm['toId']===current_user()['id'])): ?>
            <div class="dm-bubble" data-id="<?=htmlspecialchars($dm['id'])?>">
              <div class="dm-meta">
                <div>
                  <strong><?=htmlspecialchars($dm['fromUsername'])?></strong> <span class="muted">→</span> <strong><?=htmlspecialchars($dm['toUsername'])?></strong>
                </div>
                <div style="display:flex;align-items:center;gap:6px">
                  <span class="dm-time"><?=htmlspecialchars($dm['createdAt'])?></span>
                  <?php if ($dm['fromId']===current_user()['id']): ?>
                    <button class="delete-btn dm-delete-btn" title="Delete message">🗑</button>
                  <?php endif; ?>
                </div>
              </div>
              <div class="dm-body"><?=htmlspecialchars($dm['text'])?></div>
            </div>
          <?php endif; ?>
        </div>
        <?php if (current_user()): ?>
          <div class="dm-composer">
            <form method="post" action="?action=dm" style="display:flex;gap:8px;width:100%">
              <input type="hidden" name="csrf_token" value="<?=htmlspecialchars($_SESSION['csrf_token'])?>">
              <select class="input dm-select" name="to">
                <option value="" disabled selected>User</option>
                <?php foreach ($users as $uu) if ($uu['id'] !== current_user()['id']): ?>
                  <option value="<?=htmlspecialchars($uu['username'])?>"><?=htmlspecialchars($uu['username'])?></option>
                <?php endif; ?>
              </select>
              <input class="input dm-input" name="text" placeholder="Message..." required>
              <button class="btn dm-send-btn">➤</button>
            </form>
          </div>
        <?php endif; ?>
      </div>
    </div>
  </div>
  <script src="assets/app.js"></script>
</body>
</html>
