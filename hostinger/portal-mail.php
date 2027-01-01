<?php
/* Sends teachers the personal code for their first sign-in on okatanasecondaryschool.web.app.
   Lives on okatanass.com (public_html/portal-mail.php), because the free plan of the portal cannot send mail.

   The Principal's Hub asks for it with the sign-in of the principal. This script has no password and no list of its own:
   it reads the codes from the portal WITH that sign-in, so the rules of the portal decide, and it only works for the
   principal or an administrator. It sends one fixed letter, and only to addresses of okatanass.com. */
declare(strict_types=1);
const SCHOOL = 'Okatana Secondary School', FROM = 'info@okatanass.com', PORTAL = 'https://okatanasecondaryschool.web.app';
const GUIDE = '/guides/teachers-first-sign-in.pdf', ORIGINS = [PORTAL, 'https://okatanasecondaryschool.firebaseapp.com', 'https://fmsabisai.github.io'];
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

/** The guide goes along as an attachment; without it the letter still has the link. */
function guide(): ?string {
  $copy = sys_get_temp_dir() . '/okatana-first-sign-in.pdf'; if (is_file($copy) && filemtime($copy) > time() - 3600) return (string) file_get_contents($copy);
  $pdf = fetch(SITE . GUIDE); if ($pdf === null || !str_starts_with($pdf, '%PDF')) return null; @file_put_contents($copy, $pdf); return $pdf;
}

function letter(string $name, string $code, bool $attached): array {
  $show = substr($code, 0, 4) . '-' . substr($code, 4); $guide = PORTAL . GUIDE; $portal = PORTAL . '/portal'; $n = htmlspecialchars($name, ENT_QUOTES);
  $steps = [['Open ', $portal], ['Sign in with the username default_teacher and the default password. The principal’s office tells you that password separately. For your safety it is not in this email.', ''], ['Type your code. Check that you see your own name and photo, and then choose your own username and password.', '']];
  $help = ($attached ? 'The attached guide shows every step with pictures. You can also open it here: ' : 'This guide shows every step with pictures: '); $end = 'The code works once and only for you, so please do not forward this email. If something goes wrong, tell the principal’s office: they can send you a new code straight away (065 221 310).';
  $text = "Dear $name,\r\n\r\nThe teachers’ portal of our school is ready for you: your classes, marks and record sheets in one place. This is your personal code to make your own account:\r\n\r\n    $show\r\n\r\n"; foreach ($steps as $i => [$t, $u]) $text .= ($i + 1) . ". $t$u\r\n"; $text .= "\r\n$help$guide\r\n\r\n$end\r\n\r\nKind regards,\r\nThe principal’s office\r\n" . SCHOOL . "\r\n";
  $li = ''; foreach ($steps as [$t, $u]) $li .= '<li style="margin:0 0 8px">' . htmlspecialchars($t, ENT_QUOTES) . ($u ? "<a href=\"$u\">$u</a>" : '') . '</li>';
  $html = '<!doctype html><html lang="en"><body style="margin:0;padding:24px 12px;background:#fdfaf1;font:16px/1.5 Segoe UI,Arial,sans-serif;color:#10294d"><div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e3dcc6;border-radius:10px;overflow:hidden"><div style="background:#10294d;border-bottom:3px solid #eac368;padding:16px 24px;color:#fff;font-size:18px;font-weight:700">' . SCHOOL . "</div><div style=\"padding:24px\"><p style=\"margin-top:0\">Dear $n,</p><p>The teachers’ portal of our school is ready for you: your classes, marks and record sheets in one place. This is your personal code to make your own account:</p><p style=\"margin:20px 0;padding:14px;border:2px dashed #1b4a8a;border-radius:8px;text-align:center;font:700 28px/1.2 Consolas,Courier New,monospace;letter-spacing:3px\">$show</p><ol style=\"padding-left:22px\">$li</ol><p>$help<a href=\"$guide\">the guide</a>.</p><p>$end</p><p style=\"margin-bottom:0\">Kind regards,<br>The principal’s office<br>" . SCHOOL . '</p></div></div></body></html>';
  return [$text, $html];
}

function post(string $to, string $name, string $code): bool {
  $pdf = guide(); [$text, $html] = letter($name, $code, $pdf !== null); $a = 'a' . bin2hex(random_bytes(12)); $b = 'b' . bin2hex(random_bytes(12)); $part = fn(string $type, string $s) => "Content-Type: $type; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($s));
  $body = "--$a\r\nContent-Type: multipart/alternative; boundary=\"$b\"\r\n\r\n--$b\r\n" . $part('text/plain', $text) . "--$b\r\n" . $part('text/html', $html) . "--$b--\r\n";
  if ($pdf !== null) $body .= "--$a\r\nContent-Type: application/pdf; name=\"Guide-first-sign-in.pdf\"\r\nContent-Disposition: attachment; filename=\"Guide-first-sign-in.pdf\"\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($pdf));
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
