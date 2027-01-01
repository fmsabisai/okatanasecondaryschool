<?php
/* Sends teachers the personal code for their first sign-in on okatanasecondaryschool.web.app.
   Lives on okatanass.com (public_html/portal-mail.php), because the free plan of the portal cannot send mail.

   The Principal's Hub asks for it with the sign-in of the principal. This script has no password and no list of its own:
   it reads the codes from the portal WITH that sign-in, so the rules of the portal decide, and it only works for the
   principal or an administrator. It sends one fixed letter, and only to addresses of okatanass.com. */
declare(strict_types=1);
const SCHOOL = 'Okatana Secondary School', FROM = 'info@okatanass.com', PORTAL = 'https://okatanasecondaryschool.web.app';
const GUIDE = '/guides/teachers-first-sign-in.pdf', ORIGINS = [PORTAL, 'https://okatanasecondaryschool.firebaseapp.com', 'https://fmsabisai.github.io'];
// The first password of everybody, as the guide says it. Only the personal code opens an account.
const USERNAME = 'default_teacher', PASSWORD = 'Default123!!';
define('DB', getenv('PORTAL_DB') ?: 'https://firestore.googleapis.com/v1/projects/okatanasecondaryschool/databases/(default)/documents/');
define('SITE', getenv('PORTAL_SITE') ?: PORTAL);

ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8'); header('Cache-Control: no-store'); header('Vary: Origin'); header('X-Content-Type-Options: nosniff');
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if (in_array($origin, ORIGINS, true)) { header("Access-Control-Allow-Origin: $origin"); header('Access-Control-Allow-Methods: POST'); header('Access-Control-Allow-Headers: Content-Type, Authorization'); header('Access-Control-Max-Age: 3600'); }
function answer(int $status, array $body): never { http_response_code($status); echo json_encode($body); exit; }
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') { http_response_code(204); exit; }
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') answer(405, ['error' => 'Only the portal can use this address.']);

function fetch(string $url, string $token = ''): ?string {
  $c = curl_init($url); curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20, CURLOPT_HTTPHEADER => $token ? ["Authorization: Bearer $token"] : []]);
  $body = curl_exec($c); $ok = curl_getinfo($c, CURLINFO_RESPONSE_CODE) === 200; curl_close($c); return $ok && is_string($body) ? $body : null;
}
/** A document of the portal as plain values; null when it is not there or this person may not read it. */
function document(string $path, string $token): ?array {
  $plain = function (array $v) use (&$plain) { $x = reset($v); return match (key($v)) { 'mapValue' => array_map($plain, $x['fields'] ?? []), 'arrayValue' => array_map($plain, $x['values'] ?? []), 'nullValue' => null, default => $x }; };
  $body = fetch(DB . $path, $token); return $body === null ? null : array_map($plain, json_decode($body, true)['fields'] ?? []);
}

$token = preg_match('/^Bearer ([\w-]+\.[\w-]+\.[\w-]*)$/', $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '', $m) ? $m[1] : '';
$uid = $token ? (string) (json_decode((string) base64_decode(strtr(explode('.', $token)[1], '-_', '+/')), true)['user_id'] ?? '') : '';
// The name in the token counts only because the portal itself accepts the token for reading this account.
$me = preg_match('/^\w{10,128}$/', $uid) ? document("users/$uid", $token) : null;
if (!$me || !array_intersect($me['roles'] ?? [$me['role'] ?? ''], ['principal', 'admin'])) answer(403, ['error' => 'Only the principal’s office can send codes. Sign in again and try once more.']);

$codes = json_decode((string) file_get_contents('php://input'), true)['codes'] ?? null;
if (!is_array($codes) || !$codes || count($codes) > 10) answer(400, ['error' => 'Send between 1 and 10 codes at a time.']);

/** A file of the website, kept here for an hour: the guide as an attachment, and the crest for the letter. */
function file_of(string $path, string $start): ?string {
  $copy = sys_get_temp_dir() . '/okatana-' . md5($path); if (is_file($copy) && filemtime($copy) > time() - 3600) return (string) file_get_contents($copy);
  $data = fetch(SITE . $path); if ($data === null || !str_starts_with($data, $start)) return null; @file_put_contents($copy, $data); return $data;
}

/** The letter as plain text and in the colours of the school. Tables and styles in the tags, because mail programs know nothing else. */
function letter(string $name, string $code, bool $attached, bool $crest): array {
  $show = substr($code, 0, 4) . '-' . substr($code, 4); $portal = PORTAL . '/portal'; $e = fn(string $t) => htmlspecialchars($t, ENT_QUOTES);
  $intro = 'This year our school brings the daily work of teachers together in one place: the Okatana portal. You enter a mark once, and the percentage, the symbol, the record sheet and the report for the parents follow by themselves. Your account is ready. This letter shows you how to open it, and what you find inside.';
  $keys = [['Username for the first time', USERNAME], ['Password for the first time', PASSWORD], ['Your personal code', $show]];
  $steps = [['Open the portal', 'Go to okatanasecondaryschool.web.app/portal, on your phone or on a computer.'], ['Sign in the first time', 'Use the username and the password from the box above.'], ['Type your personal code', 'The portal shows your name, your subjects and your class. Is it you? Then press “Yes”.'], ['Choose your own sign-in', 'Take your own username, and a password that only you know. From then on you use only these.'], ['Add your Google email', 'If you ever forget your password, the link for a new one goes there.']];
  $inside = [['Harvest sheet', 'Every topic task, test, investigation and project of a class, as many as you give.'], ['Record sheets', 'The NIED sheet of every subject and grade, filled with one click and ready to print on the school letterhead.'], ['Attendance', 'The register of your class in one minute. The parents see it on the same day.'], ['Messages and live chat', 'Write to one parent or learner in private, or to the staff room.'], ['Timetable', 'Your own week, and the timetable of every class.'], ['Your card on the website', 'Your photo, your subjects and your class on the staff page.']];
  $first = ['Make your account, and add your Google email.', 'Check your subjects and your class. If something is wrong, tell the principal’s office.', 'Add a clear photo under “My profile”.', 'Open the harvest sheet of one class. The assessments of NIED are there already, and you can add your own.'];
  $path = 'You keep all tasks and tests of a class in one harvest sheet. The learner and the parents see a mark as soon as you save it. You choose which assessments count, and one click fills the NIED record sheet. At the end of the year you hand that sheet in to the principal.';
  $help = ($attached ? 'The attached guide shows the first sign-in with pictures.' : 'The guide shows the first sign-in with pictures.') . ' Short videos of everything else are on our website, under Guide. You can also ask Tate Pasi, the helper in the corner of every page, or the principal’s office: 065 221 310.';
  $safe = 'Your code works once, and only for you. Please do not forward this email. Is your school email still on the password that everybody got at the start? Then ask the office to change it first.';
  $n = "\r\n"; $text = "Dear $name,$n$n$intro$n$n"; foreach ($keys as [$a, $b]) $text .= "$a: $b$n"; $text .= "{$n}HOW TO START (about five minutes)$n"; foreach ($steps as $i => [$a, $b]) $text .= ($i + 1) . ". $a. $b$n"; $text .= "$n$portal$n{$n}WHAT YOU FIND INSIDE$n"; foreach ($inside as [$a, $b]) $text .= "- $a: $b$n"; $text .= "{$n}HOW A MARK TRAVELS$n$path$n{$n}PLEASE DO THIS FIRST$n"; foreach ($first as $a) $text .= "- $a$n"; $text .= "$n$help$n" . PORTAL . "/guide$n$n$safe$n{$n}Kind regards,{$n}The principal’s office$n" . SCHOOL . $n;
  $td = 'font-family:Segoe UI,Arial,sans-serif;color:#10294d;'; $h2 = fn(string $t) => "<tr><td style=\"{$td}padding:26px 32px 8px;font-size:20px;line-height:1.25;font-weight:700\">{$t}</td></tr>"; $p = fn(string $t, string $more = '') => "<tr><td style=\"{$td}padding:0 32px 14px;font-size:16px;line-height:1.55;$more\">$t</td></tr>"; $table = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">';
  $box = ''; foreach ($keys as $i => [$a, $b]) $box .= "<tr><td style=\"{$td}padding:" . ($i ? '10px' : '18px') . ' 22px 0;font-size:14px;color:#dbe6f6">' . $e($a) . "</td></tr><tr><td style=\"padding:0 22px " . ($i === 2 ? '20px' : '4px') . ';font:700 ' . ($i === 2 ? '30px' : '21px') . '/1.3 Consolas,Courier New,monospace;letter-spacing:' . ($i === 2 ? '3px' : '0') . ';color:' . ($i === 2 ? '#f6d88c' : '#ffffff') . '">' . $e($b) . '</td></tr>';
  $li = ''; foreach ($steps as $i => [$a, $b]) $li .= "<tr><td width=\"44\" valign=\"top\" style=\"padding:0 14px 14px 0\"><div style=\"width:30px;height:30px;border-radius:50%;background:#eac368;font:700 16px/30px Segoe UI,Arial,sans-serif;color:#10294d;text-align:center\">" . ($i + 1) . "</div></td><td style=\"{$td}padding:2px 0 14px;font-size:16px;line-height:1.5\"><b>" . $e($a) . '</b><br>' . str_replace('okatanasecondaryschool.web.app/portal', '<span style="word-break:break-all">okatanasecondaryschool.web.app/portal</span>', $e($b)) . '</td></tr>';
  $cards = ''; foreach (array_chunk($inside, 2) as $pair) { $cards .= '<tr>'; foreach ($pair as $i => [$a, $b]) $cards .= "<td width=\"50%\" valign=\"top\" style=\"padding:0 " . ($i ? '0 12px 6px' : '6px 12px 0') . "\">$table<tr><td height=\"96\" valign=\"top\" style=\"{$td}padding:14px 16px;background:#eef4fc;border-radius:10px;font-size:15px;line-height:1.45\"><b style=\"color:#1b4a8a;font-size:16px\">" . $e($a) . '</b><br>' . $e($b) . '</td></tr></table></td>'; $cards .= '</tr>'; }
  $todo = ''; foreach ($first as $a) $todo .= "<tr><td width=\"28\" valign=\"top\" style=\"padding:0 0 8px;font:700 17px/1.5 Segoe UI,Arial,sans-serif;color:#b07a10\">✓</td><td style=\"{$td}padding:0 0 8px;font-size:16px;line-height:1.5\">" . $e($a) . '</td></tr>';
  $logo = $crest ? '<td width="76" valign="middle" style="padding:20px 0 18px 32px"><img src="cid:crest" width="60" height="67" alt="" style="display:block;border:0"></td>' : '<td width="16"></td>';
  $html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"></head><body style="margin:0;padding:0;background:#fdfaf1">' . $table . '<tr><td align="center" style="padding:24px 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:640px;background:#ffffff;border:1px solid #e3dcc6;border-radius:14px;overflow:hidden">'
    . "<tr><td bgcolor=\"#10294d\" style=\"background:#10294d;border-bottom:4px solid #eac368\">$table<tr>$logo<td valign=\"middle\" style=\"font-family:Segoe UI,Arial,sans-serif;padding:20px 32px 18px 16px;color:#ffffff;font-size:22px;line-height:1.25;font-weight:700\">" . SCHOOL . '<br><span style="font-size:15px;font-weight:400;color:#dbe6f6">The portal for teachers</span></td></tr></table></td></tr>'
    . $p('Dear ' . $e($name) . ',', 'padding-top:28px;font-size:18px') . $p($e($intro)) . "<tr><td style=\"padding:6px 32px 4px\">$table<tr><td bgcolor=\"#1b4a8a\" style=\"background:#1b4a8a;border-radius:12px\">$table$box</table></td></tr></table></td></tr>"
    . $h2('How to start') . $p('It takes about five minutes.') . "<tr><td style=\"padding:0 32px\">$table$li</table></td></tr><tr><td style=\"padding:6px 32px 10px\"><table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr><td bgcolor=\"#eac368\" style=\"background:#eac368;border-radius:999px\"><a href=\"$portal\" style=\"display:inline-block;padding:14px 30px;font:700 17px/1.2 Segoe UI,Arial,sans-serif;color:#10294d;text-decoration:none\">Open the portal</a></td></tr></table></td></tr>"
    . $h2('What you find inside') . "<tr><td style=\"padding:4px 32px 0\">$table$cards</table></td></tr>" . $h2('How a mark travels') . $p($e($path)) . $h2('Please do this first') . "<tr><td style=\"padding:4px 32px 8px\">$table$todo</table></td></tr>"
    . $h2('Help') . $p($e($help)) . $p('<a href="' . PORTAL . '/guide/first-sign-in" style="color:#1b4a8a;font-weight:700">Watch the first sign-in</a> &nbsp; <a href="' . PORTAL . '/guide" style="color:#1b4a8a;font-weight:700">All guides and videos</a>') . "<tr><td style=\"padding:8px 32px 6px\">$table<tr><td style=\"{$td}padding:14px 18px;background:#fdf3d9;border-radius:10px;font-size:15px;line-height:1.5\">" . $e($safe) . '</td></tr></table></td></tr>'
    . $p('Kind regards,<br><b>The principal’s office</b><br>' . SCHOOL, 'padding-top:20px;padding-bottom:28px') . "<tr><td bgcolor=\"#10294d\" style=\"background:#10294d;font:14px/1.5 Segoe UI,Arial,sans-serif;color:#dbe6f6;padding:16px 32px\">Ekuku, Okatana, Oshana Region &nbsp; 065 221 310 &nbsp; info@okatanass.com</td></tr></table></td></tr></table></body></html>";
  return [$text, $html];
}

function post(string $to, string $name, string $code): bool {
  $pdf = file_of(GUIDE, '%PDF'); $crest = file_of('/logo-128.png', "\x89PNG"); [$text, $html] = letter($name, $code, $pdf !== null, $crest !== null); [$a, $b, $c] = array_map(fn($x) => $x . bin2hex(random_bytes(12)), ['a', 'b', 'c']); $part = fn(string $type, string $s, string $more = '') => "Content-Type: $type\r\n{$more}Content-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($s));
  $page = $part('text/html; charset=utf-8', $html); if ($crest !== null) $page = "Content-Type: multipart/related; boundary=\"$c\"\r\n\r\n--$c\r\n$page--$c\r\n" . $part('image/png; name="crest.png"', $crest, "Content-ID: <crest>\r\nContent-Disposition: inline; filename=\"crest.png\"\r\n") . "--$c--\r\n";
  $body = "--$a\r\nContent-Type: multipart/alternative; boundary=\"$b\"\r\n\r\n--$b\r\n" . $part('text/plain; charset=utf-8', $text) . "--$b\r\n$page--$b--\r\n";
  if ($pdf !== null) $body .= "--$a\r\n" . $part('application/pdf; name="Guide-first-sign-in.pdf"', $pdf, "Content-Disposition: attachment; filename=\"Guide-first-sign-in.pdf\"\r\n");
  $headers = ['From' => SCHOOL . ' <' . FROM . '>', 'Reply-To' => FROM, 'MIME-Version' => '1.0', 'Content-Type' => "multipart/mixed; boundary=\"$a\"", 'Message-ID' => '<' . bin2hex(random_bytes(16)) . '@okatanass.com>'];
  return mail($to, '=?UTF-8?B?' . base64_encode('Your personal code for the Okatana teachers’ portal') . '?=', $body . "--$a--\r\n", $headers, '-f' . FROM);
}

$sent = []; $failed = [];
foreach ($codes as $code) {
  if (!is_string($code) || !preg_match('/^[A-Z2-9]{8}$/', $code)) { $failed[] = ['code' => (string) json_encode($code), 'reason' => 'This is not a code.']; continue; }
  $d = document("staffCodes/$code", $token); $name = trim(preg_replace('/[\x00-\x1f\x7f]+/', ' ', (string) ($d['name'] ?? ''))); $to = strtolower((string) ($d['account']['schoolEmail'] ?? ''));
  if (!$d || $name === '') $failed[] = ['code' => $code, 'reason' => 'This code does not exist any more.'];
  elseif (!preg_match('/^[a-z0-9][a-z0-9._-]{0,60}@okatanass\.com$/', $to)) $failed[] = ['code' => $code, 'reason' => "$name has no okatanass.com address."];
  elseif (!post($to, $name, $code)) $failed[] = ['code' => $code, 'reason' => "The mail to $to was not accepted. Try again later."];
  else $sent[] = $code;
}
answer(200, ['sent' => $sent, 'failed' => $failed]);
