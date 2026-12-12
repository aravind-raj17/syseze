<?php

declare(strict_types=1);

/**
 * SysEze IT Service Portal — server API (Hostinger, PHP 8.1+).
 *
 * The React app is otherwise serverless (Firebase); this endpoint does the
 * few things a browser must never be trusted with:
 *   - sending email (ticket notifications, approval requests, feedback asks)
 *   - Firebase Admin actions (temporary passwords, disabling logins)
 *
 * Every authenticated call carries a Firebase ID token which is verified
 * here; the caller's role is then re-read from Firestore. Recipients and
 * email content are always derived from Firestore data, never from the
 * request body, so the endpoint can't be used as an open mail relay.
 */

use Syseze\PortalApi\CompanyMatch;
use Syseze\PortalApi\Config;
use Syseze\PortalApi\Firebase;
use Syseze\PortalApi\Inbox;
use Syseze\PortalApi\Mail;
use Syseze\PortalApi\RateLimit;
use Syseze\PortalApi\Vault;

ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
header('Referrer-Policy: no-referrer');
header('X-Frame-Options: DENY');

require __DIR__ . '/lib/Config.php';
require __DIR__ . '/lib/RateLimit.php';
require __DIR__ . '/lib/Vault.php';

function respond(array $data, int $status = 200): never
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function fail(string $message, int $status = 400): never
{
    respond(['ok' => false, 'error' => $message], $status);
}

const STAFF_ROLES = ['admin', 'agent', 'standard', 'helpdesk'];
/** Company people who use the Service Desk (managers are client users too). */
const COMPANY_ROLES = ['client', 'manager'];

function ticketRef(string $id): string
{
    return 'TKT-' . strtoupper(substr($id, 0, 6));
}

/** Cost line for an approval: free text, or amount + currency on older requests. */
function approvalCost(array $a): string
{
    if (trim((string) ($a['costText'] ?? '')) !== '') {
        return trim((string) $a['costText']);
    }
    if ((float) ($a['amount'] ?? 0) > 0) {
        return trim(($a['currency'] ?? '') . ' ' . number_format((float) $a['amount'], 2));
    }
    return '';
}

/** How a ticket was closed (mirrors RESOLUTIONS in src/ticketConstants.js). */
const RESOLUTIONS = [
    'completed' => ['Completed', true],
    'workaround' => ['Workaround provided', true],
    'cancelled' => ['Cancelled', false],
    'rejected' => ['Rejected', false],
    'declined' => ['Declined', false],
    'duplicate' => ['Duplicate', false],
    'cannot_reproduce' => ['Cannot reproduce', false],
    'no_response' => ['No response from user', false],
];

function tsSeconds(mixed $v): int
{
    if ($v instanceof \DateTimeInterface) {
        return $v->getTimestamp();
    }
    return is_string($v) && $v !== '' ? (int) strtotime($v) : 0;
}

function isStaffUser(?array $u): bool
{
    return $u !== null && in_array($u['role'] ?? '', STAFF_ROLES, true) && ($u['active'] ?? true) !== false;
}

$action = (string) ($_GET['action'] ?? '');
$ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';

// ------------------------------------------------------------ health (GET)
if ($action === 'health') {
    respond([
        'ok' => true,
        'email' => (Config::graphConfigured() || (Config::smtpConfigured() && Config::vendorAutoload() !== null)),
        'emailVia' => Config::graphConfigured() ? 'microsoft365' : (Config::smtpConfigured() ? 'smtp' : null),
        'admin' => Config::serviceAccountPath() !== null && Config::vendorAutoload() !== null,
        'adminReport' => (bool) Config::env('ADMIN_REPORT_EMAIL'),
        'clientIp' => $ip,
        'vault' => Vault::configured(),
    ]);
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    fail('Method not allowed.', 405);
}

// Same-origin only: browsers always send Origin on cross-site POSTs.
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '') {
    $allowed = array_filter(array_map('trim', explode(',', (string) Config::env('ALLOWED_ORIGINS', ''))));
    $allowed[] = Config::portalUrl();
    $allowed[] = 'https://assets.syseze.com';
    $allowed[] = 'https://tickets.syseze.com';
    $self = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off' ? 'https://' : 'http://') . ($_SERVER['HTTP_HOST'] ?? '');
    $allowed[] = $self;
    if (!in_array(rtrim($origin, '/'), array_map(fn ($o) => rtrim($o, '/'), $allowed), true)) {
        fail('Origin not allowed.', 403);
    }
}

if (!RateLimit::hit('ip', $ip, 120, 600)) {
    fail('Too many requests. Please wait a few minutes.', 429);
}

$autoload = Config::vendorAutoload();
$saPath = Config::serviceAccountPath();
if ($autoload === null || $saPath === null) {
    fail('Server features are not configured yet.', 503);
}
require $autoload;
require __DIR__ . '/lib/Firebase.php';
require __DIR__ . '/lib/Mail.php';
require __DIR__ . '/lib/CompanyMatch.php';
require __DIR__ . '/lib/Inbox.php';

$raw = file_get_contents('php://input', false, null, 0, 65536) ?: '';
$body = json_decode($raw, true);
if (!is_array($body)) {
    $body = [];
}

try {
    $fb = new Firebase($saPath);
} catch (Throwable $e) {
    error_log('[portal-api] ' . $e->getMessage());
    fail('Server features are not configured yet.', 503);
}

$portal = Config::portalUrl();

// Helpers that need Firestore ---------------------------------------------

$findUserByEmail = function (string $email) use ($fb): ?array {
    $email = trim($email);
    if ($email === '') {
        return null;
    }
    return $fb->findOne('users', 'email', strtolower($email)) ?? $fb->findOne('users', 'email', $email);
};

$clientName = function (?string $clientId) use ($fb): string {
    if (!$clientId) {
        return '';
    }
    $c = $fb->getDoc('clients', $clientId);
    return (string) ($c['name'] ?? '');
};

$safeSend = function (string $to, string $name, string $subject, string $html, ?string $replyTo = null): bool {
    try {
        Mail::send($to, $name, $subject, $html, $replyTo);
        return true;
    } catch (Throwable $e) {
        error_log('[portal-api] send failed: ' . $e->getMessage());
        return false;
    }
};

$audit = function (string $actionName, string $actor, array $details) use ($fb): void {
    try {
        $fb->addDoc('auditLog', ['action' => $actionName, 'actorEmail' => $actor, 'details' => $details, 'at' => Firebase::now(), 'source' => 'server']);
    } catch (Throwable $e) {
        error_log('[portal-api] audit failed: ' . $e->getMessage());
    }
};

// Per-company ticket numbers: ARP-001, ARP-002, CMART-001 … The prefix is
// the company's code (Companies page); the counter lives in
// counters/{clientId}.ticketSeq and only ever goes up. Assigned once.
$companyPrefix = function (?array $client): string {
    $code = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string) ($client['code'] ?? '')));
    if ($code === '') {
        $code = strtoupper(substr(preg_replace('/[^A-Za-z0-9]/', '', (string) ($client['name'] ?? '')), 0, 4));
    }
    return $code !== '' ? substr($code, 0, 10) : 'TKT';
};
$assignRef = function (array $t) use ($fb, $companyPrefix): string {
    if (!empty($t['ref'])) {
        return (string) $t['ref'];
    }
    $clientId = (string) ($t['clientId'] ?? '');
    try {
        $client = $clientId !== '' ? $fb->getDoc('clients', $clientId) : null;
        $n = $fb->incrementCounter('counters', $clientId !== '' ? $clientId : 'none', 'ticketSeq');
        $ref = sprintf('%s-%03d', $companyPrefix($client), $n);
        $fb->patchDoc('tickets', (string) $t['id'], ['ref' => $ref, 'refNumber' => $n]);
        return $ref;
    } catch (Throwable $e) {
        error_log('[portal-api] assignRef: ' . $e->getMessage());
        return ticketRef((string) $t['id']);
    }
};

// ----------------------------------------------- email -> tickets (shared)
// An admin turns this on in Settings and names the IT support mailbox. The
// server reads that mailbox through Microsoft Graph (Mail.ReadWrite).
$ticketSettingsDoc = null;
$inboxSettings = function () use ($fb, &$ticketSettingsDoc): array {
    $ticketSettingsDoc ??= ($fb->getDoc('settings', 'ticketing') ?? []);
    $mb = strtolower(trim((string) ($ticketSettingsDoc['supportMailbox'] ?? '')));
    $on = !empty($ticketSettingsDoc['emailToTicket']) && filter_var($mb, FILTER_VALIDATE_EMAIL) !== false && Config::graphConfigured();
    return ['on' => $on, 'mailbox' => $mb, 'settings' => $ticketSettingsDoc];
};
/** Where replies to ticket emails should go: the support mailbox when email tickets are on. */
$inboxReplyTo = function () use ($inboxSettings): ?string {
    $i = $inboxSettings();
    return $i['on'] ? $i['mailbox'] : null;
};
/**
 * Can we email the requester, and how? 'portal' = an active company user
 * with a login; 'email' = someone who emailed in and has no login; '' = no.
 */
$requesterReach = function (array $t) use ($fb): string {
    $u = !empty($t['requesterUid']) ? $fb->getDoc('users', (string) $t['requesterUid']) : null;
    if ($u) {
        return in_array($u['role'] ?? '', COMPANY_ROLES, true) && ($u['active'] ?? true) !== false ? 'portal' : '';
    }
    return !empty($t['emailRequester']) && filter_var((string) ($t['requester'] ?? ''), FILTER_VALIDATE_EMAIL) ? 'email' : '';
};
/** Adjusts a requester email card: no portal buttons for email-only people. */
$requesterCard = function (array $c, string $reach) use ($inboxReplyTo): array {
    if ($reach === 'email') {
        unset($c['button'], $c['secondary']);
        $c['footer'] = 'Reply to this email to add information or to reopen your request. Please keep the reference in the subject.';
    } elseif ($inboxReplyTo()) {
        $c['footer'] = 'You can reply to this email or use the portal. Please keep the reference in the subject.';
    }
    return $c;
};

// ------------------------------------------- approval links (sponsors)
// The approver's link is /approve/<approvalId>.<key>. The approval id is
// visible to staff, but the key is only ever emailed (or handed to a staff
// member through the audited approval_link action); we store only its
// SHA-256 in approvalKeys, which no browser can read. Decisions are recorded
// here on the server, never by the browser writing Firestore.
$approvalKey = function (string $id) use ($fb): string {
    $k = bin2hex(random_bytes(16));
    $doc = $fb->getDoc('approvalKeys', $id);
    $hashes = array_slice(array_values(array_filter((array) ($doc['hashes'] ?? []), 'is_string')), -4);
    $hashes[] = hash('sha256', $k);
    $doc ? $fb->patchDoc('approvalKeys', $id, ['hashes' => $hashes]) : $fb->createDoc('approvalKeys', $id, ['hashes' => $hashes, 'createdAt' => Firebase::now()]);
    return $id . '.' . $k;
};
$approvalFromToken = function (string $token) use ($fb): ?array {
    if (!preg_match('/^([a-f0-9]{48})\.([a-f0-9]{32})$/', $token, $m)) {
        return null;
    }
    $keys = $fb->getDoc('approvalKeys', $m[1]);
    $hash = hash('sha256', $m[2]);
    foreach ((array) ($keys['hashes'] ?? []) as $h) {
        if (is_string($h) && hash_equals($h, $hash)) {
            $a = $fb->getDoc('approvals', $m[1]);
            return $a ? $a + ['id' => $m[1]] : null;
        }
    }
    return null;
};

// The approver must be someone at the ticket's own company: an active client
// user or company manager of that company, or the company's named approver.
// Never the person who raised the ticket or the staff member asking. This is
// checked before any link is issued and again when the decision arrives, so
// staff can't route an approval to an address they control.
$approverAllowed = function (array $a) use ($fb, $findUserByEmail): bool {
    $email = strtolower(trim((string) ($a['approverEmail'] ?? '')));
    $ticket = $fb->getDoc('tickets', (string) ($a['ticketId'] ?? ''));
    if ($email === '' || !$ticket) {
        return false;
    }
    $clientId = (string) ($ticket['clientId'] ?? '');
    if ($clientId === '' || (($a['clientId'] ?? '') !== '' && $a['clientId'] !== $clientId)) {
        return false;
    }
    if ($email === strtolower((string) ($ticket['requester'] ?? '')) || $email === strtolower((string) ($a['requestedBy'] ?? ''))) {
        return false;
    }
    $client = $fb->getDoc('clients', $clientId);
    if ($client && $email === strtolower(trim((string) ($client['approverEmail'] ?? '')))) {
        return true;
    }
    $u = $findUserByEmail($email);
    return $u !== null
        && in_array($u['role'] ?? '', COMPANY_ROLES, true)
        && ($u['active'] ?? true) !== false
        && ($u['clientId'] ?? '') === $clientId;
};

// Public: what the approver sees on /approve/<token>.
if ($action === 'approval_view') {
    if (!RateLimit::hit('approval_view', $ip, 60, 600)) {
        fail('Too many requests.', 429);
    }
    $a = $approvalFromToken((string) ($body['token'] ?? ''));
    if (!$a) {
        fail('Not found.', 404);
    }
    $out = [];
    foreach (['status', 'item', 'requestType', 'ticketRef', 'ticketTitle', 'ticketDescription', 'clientName', 'requesterName', 'requestedByName', 'approverName', 'notes', 'costText', 'amount', 'currency', 'decidedByName', 'decisionComment'] as $k) {
        if (array_key_exists($k, $a)) {
            $out[$k] = $a[$k];
        }
    }
    $out['expiresAtMs'] = tsSeconds($a['expiresAt'] ?? null) * 1000;
    respond(['ok' => true, 'approval' => $out]);
}

// Public: the approver records their decision; then the ticket is updated
// and everyone is told. Only once, only while pending and not expired.
if ($action === 'approval_decide') {
    if (!RateLimit::hit('approval', $ip, 20, 600)) {
        fail('Too many requests.', 429);
    }
    $a = $approvalFromToken((string) ($body['token'] ?? ''));
    if (!$a) {
        fail('Not found.', 404);
    }
    $id = (string) $a['id'];
    $decision = (string) ($body['decision'] ?? '');
    if (!in_array($decision, ['approved', 'rejected'], true)) {
        fail('Choose approve or reject.');
    }
    if (($a['status'] ?? '') !== 'pending' || tsSeconds($a['expiresAt'] ?? null) < time()) {
        fail('This request has already been decided, cancelled or has expired.', 409);
    }
    if (!$approverAllowed($a)) {
        fail('This approval link is no longer valid. Please contact the IT technician.', 409);
    }
    $comment = mb_substr(trim((string) ($body['comment'] ?? '')), 0, 1000);
    if ($decision === 'rejected' && $comment === '') {
        fail('Please add a short reason.');
    }
    $fb->patchDoc('approvals', $id, [
        'status' => $decision,
        'decidedAt' => Firebase::now(),
        'decisionComment' => $comment,
        // Shown everywhere as the decider: the approver the link was sent
        // to, not whatever name was typed on the page (kept separately).
        'decidedByName' => (string) (($a['approverName'] ?? '') ?: ($a['approverEmail'] ?? '')),
        'decidedByEmail' => strtolower((string) ($a['approverEmail'] ?? '')),
        'decidedByTypedName' => mb_substr(trim((string) ($body['name'] ?? '')), 0, 120),
        'decidedIp' => $ip,
        'decidedUserAgent' => mb_substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 300),
        'notifiedAt' => Firebase::now(),
    ]);
    $fb->deleteDoc('approvalKeys', $id);
    $a = $fb->getDoc('approvals', $id) ?? [];
    $ticket = $fb->getDoc('tickets', (string) ($a['ticketId'] ?? ''));
    $decider = (($a['decidedByName'] ?? '') ?: ($a['approverName'] ?? 'The approver'));

    // Bring the ticket up to date right away so the requester sees it.
    if ($ticket) {
        $patch = [
            'approvalStatus' => (string) $a['status'],
            'approvalDecidedAt' => Firebase::now(),
            'approvalDecidedBy' => $decider,
            'updatedAt' => Firebase::now(),
        ];
        $reason = trim((string) ($a['decisionComment'] ?? ''));
        $ticketOpen = !in_array($ticket['status'] ?? '', ['Solved', 'Closed'], true);
        if ($a['status'] === 'rejected' && $ticketOpen) {
            // A rejected request is finished: close the ticket as Rejected.
            // The requester is told below, so no separate closure email.
            $patch += [
                'status' => 'Closed',
                'resolution' => 'rejected',
                'resolutionNote' => "Rejected by {$decider} (business sponsor)." . ($reason !== '' ? " Reason: {$reason}" : ''),
                'closedAt' => Firebase::now(),
                'closedBy' => 'approval',
                'closedByName' => $decider,
                'closeNotifiedAt' => Firebase::now(),
            ];
            if (empty($ticket['solvedAt'])) {
                $patch['solvedAt'] = Firebase::now();
            }
        } elseif (($ticket['status'] ?? '') === 'Awaiting Approval') {
            $patch['status'] = 'Processing';
        }
        try {
            $fb->patchDoc('tickets', $ticket['id'], $patch);
            $fb->addDoc('ticketComments', [
                'ticketId' => $ticket['id'],
                'type' => 'system',
                'content' => $a['status'] === 'approved'
                    ? "Approval granted by {$decider} for \"{$a['item']}\". Your technician will now go ahead."
                    : "{$decider} rejected this request" . ($reason !== '' ? " — \"{$reason}\"" : '') . '. The ticket is closed as Rejected.',
                'authorEmail' => 'system',
                'authorName' => 'SysEze Service Desk',
                'visibility' => 'public',
                'requesterUid' => $ticket['requesterUid'] ?? null,
                'createdAt' => Firebase::now(),
            ]);
        } catch (Throwable $e) {
            error_log('[portal-api] approval ticket sync: ' . $e->getMessage());
        }
    }
    $recipients = array_unique(array_filter([strtolower((string) ($a['requestedBy'] ?? '')), strtolower((string) ($ticket['assignedTo'] ?? ''))]));
    $approved = $a['status'] === 'approved';
    $sent = 0;
    foreach ($recipients as $to) {
        $u = $findUserByEmail($to);
        if (!isStaffUser($u)) {
            continue;
        }
        $html = Mail::render([
            'heading' => $approved ? 'Approval granted ✅' : 'Approval rejected — ticket closed',
            'intro' => (($a['decidedByName'] ?? '') ?: ($a['approverName'] ?? 'The approver')) . ($approved ? ' approved the request below. You can go ahead.' : ' rejected the request below, so the ticket has been closed as Rejected. No further work is needed.'),
            'rows' => [
                'Request type' => (string) ($a['requestType'] ?? ''),
                'Item' => (string) $a['item'],
                'Ticket' => ($a['ticketRef'] ?? '') . ' — ' . ($a['ticketTitle'] ?? ''),
                'Company' => (string) ($a['clientName'] ?? ''),
            ],
            'quote' => (string) ($a['decisionComment'] ?? ''),
            'button' => ['label' => 'Open ticket', 'url' => $portal . '/tickets/' . ($a['ticketId'] ?? '')],
        ]);
        $sent += $safeSend($to, (string) ($u['name'] ?? $to), '[' . ($a['ticketRef'] ?? '') . '] Approval ' . $a['status'] . ': ' . $a['item'], $html) ? 1 : 0;
    }
    // Tell the person who raised the ticket.
    $reach = $ticket ? $requesterReach($ticket) : '';
    if ($reach !== '') {
        $reqUser = !empty($ticket['requesterUid']) ? $fb->getDoc('users', (string) $ticket['requesterUid']) : null;
        $reqEmail = strtolower((string) ($ticket['requester'] ?? $reqUser['email'] ?? ''));
        $reqName = (string) (($ticket['requesterName'] ?? '') ?: ($reqUser['name'] ?? '') ?: $reqEmail);
        $sent += $safeSend($reqEmail, $reqName, '[' . ($a['ticketRef'] ?? '') . '] ' . ($approved ? 'Approved — work is going ahead' : 'Rejected: ' . ($a['ticketTitle'] ?? '')), Mail::render($requesterCard([
            'heading' => $approved ? 'Your request has been approved' : 'Your request was rejected',
            'intro' => "Hi {$reqName},\n" . ($approved
                ? "{$decider} approved your request, so your technician will now go ahead. Your ticket is back in progress."
                : "{$decider} (business sponsor) rejected your request, so the ticket has been closed. If you think this is a mistake, please speak to {$decider}."),
            'rows' => ['Reference' => (string) ($a['ticketRef'] ?? ''), 'Request' => (string) ($a['ticketTitle'] ?? ''), 'Decision' => $approved ? 'Approved' : 'Rejected', 'Status' => $approved ? 'In progress' : 'Closed — Rejected'],
            'quote' => $approved ? '' : (string) ($a['decisionComment'] ?? ''),
            'button' => ['label' => 'View your ticket', 'url' => $portal . '/portal/tickets/' . $ticket['id']],
        ], $reach)), $inboxReplyTo()) ? 1 : 0;
    }
    respond(['ok' => true, 'sent' => $sent]);
}

// ------------------------------------------------- public: password reset
// Sends our own branded reset email (from MAIL_FROM via Microsoft 365)
// instead of Firebase's noreply one. The link opens /reset-password on the
// portal. Always answers "ok" so it can't be used to discover accounts.
// ------------------------------------------- public: scheduled jobs
// Pinged hourly by a GitHub Actions schedule. Takes no input and only does
// work that is already due, so it is safe to leave unauthenticated:
//   * "How did we do?" email one day after a ticket is closed as Completed
//     or Workaround provided (once per closure, never if already rated).
// Sign-in log (admins only; kept 30 days). The IP comes from the server
// connection, the site from the request's Origin; never from the body.
$signinSite = function () use ($origin): string {
    $h = (string) parse_url($origin, PHP_URL_HOST);
    return str_starts_with($h, 'tickets.') ? 'Service Desk' : (str_starts_with($h, 'assets.') ? 'Asset Inventory' : ($h !== '' ? $h : 'Unknown'));
};
$logSignin = function (array $fields) use ($fb, $ip, $signinSite): void {
    try {
        $fb->addDoc('signInLogs', array_merge([
            'ip' => $ip,
            'userAgent' => mb_substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 300),
            'site' => $signinSite(),
            'at' => Firebase::now(),
            'expireAt' => Firebase::now()->modify('+30 days'),
        ], $fields));
    } catch (Throwable $e) {
        error_log('[portal-api] signin log failed: ' . $e->getMessage());
    }
};

// Failed sign-in attempt (the browser reports it; Firebase checked the
// password). Rate-limited per IP so it can't be used to flood the log.
if ($action === 'log_signin_failed') {
    if (RateLimit::hit('signin_fail', $ip, 30, 3600)) {
        $email = strtolower(mb_substr(trim((string) ($body['email'] ?? '')), 0, 200));
        if ($email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $u = $findUserByEmail($email);
            $logSignin(['outcome' => 'failed', 'email' => $email, 'name' => (string) ($u['name'] ?? ''), 'role' => (string) ($u['role'] ?? ''), 'uid' => (string) ($u['id'] ?? '')]);
        }
    }
    respond(['ok' => true]);
}

if ($action === 'scheduled_jobs') {
    if (!RateLimit::hit('jobs', 'global', 20, 3600)) {
        respond(['ok' => true, 'skipped' => 'rate']);
    }
    $now = time();
    $sent = 0;
    $checked = 0;
    $numbered = 0;
    try {
        // Give a company number to any ticket that doesn't have one yet
        // (older tickets, or if the browser's notify call never arrived).
        // Skips the last 10 minutes so it never races ticket creation.
        $unnumbered = array_filter($fb->listDocs('tickets'), fn ($t) => empty($t['ref']) && tsSeconds($t['createdAt'] ?? null) < $now - 600);
        usort($unnumbered, fn ($a, $b) => tsSeconds($a['createdAt'] ?? null) <=> tsSeconds($b['createdAt'] ?? null));
        foreach ($unnumbered as $t) {
            $assignRef($t);
            $numbered++;
        }

        foreach ($fb->whereEquals('tickets', 'status', 'Closed', 1000) as $t) {
            $res = RESOLUTIONS[(string) ($t['resolution'] ?? '')] ?? null;
            if (!$res || !$res[1] || !empty($t['rating'])) {
                continue;
            }
            $closed = tsSeconds($t['closedAt'] ?? null);
            if ($closed === 0 || $closed > $now - 86400 || $closed < $now - 14 * 86400) {
                continue;
            }
            if (tsSeconds($t['feedbackRequestedAt'] ?? null) >= $closed) {
                continue;
            }
            $checked++;
            $requester = !empty($t['requesterUid']) ? $fb->getDoc('users', (string) $t['requesterUid']) : null;
            $fb->patchDoc('tickets', $t['id'], ['feedbackRequestedAt' => Firebase::now()]);
            if (!$requester || !in_array($requester['role'] ?? '', COMPANY_ROLES, true) || ($requester['active'] ?? true) === false) {
                continue;
            }
            $ref = (string) (($t['ref'] ?? '') ?: ticketRef($t['id']));
            $name = (string) (($t['requesterName'] ?? '') ?: ($requester['name'] ?? '') ?: $t['requester']);
            $tech = (string) (($t['closedByName'] ?? '') ?: ($t['assignedToName'] ?? '') ?: 'our technician');
            $url = $portal . '/portal/tickets/' . $t['id'];
            if ($safeSend(strtolower((string) $t['requester']), $name, "[{$ref}] How did we do?", Mail::render([
                'heading' => 'How did we do?',
                'intro' => "Hi {$name},\nYesterday {$tech} closed your request. Please take a few seconds to rate the support you received — it helps us improve.",
                'rows' => ['Reference' => $ref, 'Title' => (string) $t['title'], 'Outcome' => $res[0]],
                'button' => ['label' => '★★★★★  Rate our support', 'url' => $url],
                'secondary' => ['label' => 'Not fixed? Reopen', 'url' => $url],
            ]))) {
                $sent++;
            }
            if ($sent >= 50) {
                break;
            }
        }
    } catch (Throwable $e) {
        error_log('[portal-api] scheduled_jobs: ' . $e->getMessage());
        respond(['ok' => false, 'error' => 'Job failed.'], 500);
    }
    // Sign-in logs are kept for 30 days.
    $purged = 0;
    try {
        foreach ($fb->olderThan('signInLogs', 'at', Firebase::now()->modify('-30 days'), 400) as $id) {
            $fb->deleteDoc('signInLogs', $id);
            $purged++;
        }
    } catch (Throwable $e) {
        error_log('[portal-api] signin purge: ' . $e->getMessage());
    }
    respond(['ok' => true, 'numbered' => $numbered, 'feedbackDue' => $checked, 'feedbackSent' => $sent, 'signinLogsPurged' => $purged]);
}

// ---------------------------------------------- public: read the mailbox
// Called every 5 minutes by a Hostinger cron job (see README) and by the
// "Check now" button. Takes no input and only processes new, unread email
// that arrived after the feature was switched on. Each email becomes either
// a reply on the ticket named in its subject ([ARP-012]) or a new ticket in
// Triage, if it comes from a company user or one of a company's domains.
if ($action === 'mail_poll') {
    if (!RateLimit::hit('mailpoll', 'global', 40, 600)) {
        respond(['ok' => true, 'skipped' => 'rate']);
    }
    $inbox = $inboxSettings();
    if (!$inbox['on']) {
        respond(['ok' => true, 'skipped' => 'off']);
    }
    $lock = @fopen((Config::dir() ?? sys_get_temp_dir()) . '/mail-poll.lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) {
        respond(['ok' => true, 'skipped' => 'busy']);
    }
    $mb = $inbox['mailbox'];
    $now = Firebase::now();
    $state = $fb->getDoc('serverState', 'inbox');
    if (!$state || ($state['mailbox'] ?? '') !== $mb || empty($state['since'])) {
        // First run (or a new mailbox): start from now, never the backlog.
        $fresh = ['mailbox' => $mb, 'since' => $now->format('Y-m-d\TH:i:s\Z'), 'startedAt' => $now];
        $state ? $fb->patchDoc('serverState', 'inbox', $fresh) : $fb->createDoc('serverState', 'inbox', $fresh);
        $state = $fresh;
    }
    $saveState = function (array $fields) use ($fb): void {
        try {
            $fb->patchDoc('serverState', 'inbox', $fields);
        } catch (Throwable $e) {
            error_log('[portal-api] inbox state: ' . $e->getMessage());
        }
    };

    $base = 'https://graph.microsoft.com/v1.0/users/' . rawurlencode($mb);
    $q = http_build_query([
        '$filter' => "receivedDateTime ge {$state['since']} and isRead eq false",
        '$orderby' => 'receivedDateTime asc',
        '$top' => 25,
        '$select' => 'id,subject,from,uniqueBody,body,internetMessageId,receivedDateTime,hasAttachments,internetMessageHeaders',
    ], '', '&', PHP_QUERY_RFC3986);
    try {
        $r = Mail::graph('GET', "{$base}/mailFolders/inbox/messages?{$q}", null, ['Prefer: outlook.body-content-type="text"']);
    } catch (Throwable $e) {
        $r = ['status' => 0, 'json' => null];
    }
    if ($r['status'] !== 200) {
        $why = (string) ($r['json']['error']['code'] ?? 'no response');
        error_log('[portal-api] mail_poll read failed: HTTP ' . $r['status'] . ' ' . $why);
        $saveState(['lastRunAt' => $now, 'lastOk' => false, 'lastError' => "Could not read {$mb} (HTTP {$r['status']}, {$why}). Check that the app has the Mail.ReadWrite permission for this mailbox."]);
        respond(['ok' => false, 'error' => 'Could not read the mailbox.'], 502);
    }

    $clients = $fb->listDocs('clients');
    $clientById = [];
    foreach ($clients as $c) {
        $clientById[$c['id']] = $c;
    }
    $mailFrom = strtolower((string) Config::env('MAIL_FROM', ''));
    $settings = $inbox['settings'];
    $counts = ['created' => 0, 'replies' => 0, 'skipped' => 0];

    // A reply from email onto an existing ticket.
    $addReply = function (array $t, string $from, string $fromName, ?array $sender, bool $senderStaff, string $text, string $imid) use ($fb, $now, $assignRef, $safeSend, $requesterReach, $requesterCard, $findUserByEmail, $inboxReplyTo, $portal): void {
        if ($fb->findOne('ticketComments', 'emailMessageId', $imid)) {
            return;
        }
        $ref = $assignRef($t);
        $name = (string) (($sender['name'] ?? '') ?: $fromName);
        $fb->createDoc('ticketComments', Inbox::newId(), [
            'ticketId' => $t['id'],
            'type' => 'followup',
            'content' => $text,
            'authorEmail' => $from,
            'authorName' => $name,
            'visibility' => 'public',
            'requesterUid' => $t['requesterUid'] ?? null,
            'via' => 'email',
            'emailMessageId' => $imid,
            'createdAt' => $now,
            'notifiedAt' => $now,
        ]);
        $patch = ['updatedAt' => $now];
        $status = (string) ($t['status'] ?? '');
        $requesterEmail = strtolower((string) ($t['requester'] ?? ''));
        $requesterName = (string) (($t['requesterName'] ?? '') ?: $requesterEmail);
        $staffUrl = $portal . '/tickets/' . $t['id'];
        $title = (string) ($t['title'] ?? '');

        if ($senderStaff) {
            $fb->patchDoc('tickets', $t['id'], $patch);
            $reach = $requesterReach($t);
            if ($reach !== '' && $requesterEmail !== $from) {
                $safeSend($requesterEmail, $requesterName, "[{$ref}] New reply: {$title}", Mail::render($requesterCard([
                    'heading' => "{$name} replied to your request",
                    'rows' => ['Reference' => $ref, 'Title' => $title],
                    'quote' => mb_strimwidth($text, 0, 3000, '…'),
                    'button' => ['label' => 'View and reply', 'url' => $portal . '/portal/tickets/' . $t['id']],
                ], $reach)), $inboxReplyTo());
            }
            return;
        }

        // From the requester's side: wake the ticket up if it was waiting or closed.
        $note = '';
        if ($status === 'Pending') {
            $patch['status'] = 'Processing';
            $note = "{$name} replied by email; back in progress.";
        } elseif (in_array($status, ['Solved', 'Closed'], true)) {
            $patch += ['status' => 'Processing', 'solvedAt' => null, 'closedAt' => null, 'resolution' => null, 'resolutionNote' => null];
            $note = "Reopened by an email reply from {$name}.";
        }
        $fb->patchDoc('tickets', $t['id'], $patch);
        if ($note !== '') {
            $fb->createDoc('ticketComments', Inbox::newId(), [
                'ticketId' => $t['id'], 'type' => 'system', 'content' => $note, 'authorEmail' => $from, 'authorName' => $name,
                'visibility' => 'public', 'requesterUid' => $t['requesterUid'] ?? null, 'createdAt' => $now,
            ]);
        }
        $assigneeEmail = strtolower((string) ($t['assignedTo'] ?? ''));
        $assignee = $assigneeEmail !== '' ? $findUserByEmail($assigneeEmail) : null;
        if (isStaffUser($assignee)) {
            $safeSend($assigneeEmail, (string) $assignee['name'], "[{$ref}] " . ($note !== '' && $status !== 'Pending' ? 'Reopened — ' : '') . "{$name} replied: {$title}", Mail::render([
                'heading' => "{$name} replied by email",
                'intro' => $note,
                'rows' => ['Reference' => $ref, 'Title' => $title, 'From' => "{$name} <{$from}>"],
                'quote' => mb_strimwidth($text, 0, 3000, '…'),
                'button' => ['label' => 'Open ticket', 'url' => $staffUrl],
                'footer' => 'Reply to this email to answer them; your reply is added to the ticket and sent to the requester.',
            ]), $inboxReplyTo());
        }
    };

    // A brand-new ticket from an email; goes to Triage like portal tickets.
    $createFromEmail = function (array $client, string $from, string $fromName, ?string $requesterUid, string $subject, string $text, string $imid, string $followUpOf) use ($fb, $now, $settings, $assignRef, $safeSend, $findUserByEmail, $requesterCard, $inboxReplyTo, $portal): void {
        if ($fb->findOne('tickets', 'emailMessageId', $imid)) {
            return;
        }
        $assignTo = strtolower((string) (($client['defaultAssigneeEmail'] ?? '') ?: ($settings['defaultAssigneeEmail'] ?? '')));
        $assignName = (string) (($client['defaultAssigneeEmail'] ?? '') ? (($client['defaultAssigneeName'] ?? '') ?: $assignTo) : (($settings['defaultAssigneeName'] ?? '') ?: $assignTo));
        $title = Inbox::cleanSubject($subject) ?: '(no subject)';
        $description = ($followUpOf !== '' ? "Follow-up to {$followUpOf}, which was already closed.\n\n" : '') . ($text !== '' ? $text : '(The email had no text.)');
        $id = Inbox::newId();
        $fields = [
            'title' => $title,
            'clientId' => (string) $client['id'],
            'assetId' => null,
            'type' => null,
            'category' => 'Other',
            'description' => $description,
            'status' => 'New',
            'urgency' => 'Medium',
            'impact' => 'Medium',
            'priority' => 'Medium',
            'location' => '',
            'source' => 'Email',
            'requester' => $from,
            'requesterName' => $fromName,
            'requesterUid' => $requesterUid,
            'emailRequester' => true,
            'emailMessageId' => $imid,
            'observers' => [],
            'assignedTo' => $assignTo,
            'assignedToName' => $assignName,
            'dueDate' => null,
            'createdBy' => 'email',
            'createdAt' => $now,
            'updatedAt' => $now,
            'solvedAt' => null,
            'closedAt' => null,
            'rating' => null,
            'feedback' => '',
            'approvalStatus' => null,
            'notifiedCreatedAt' => $now,
        ];
        $fb->createDoc('tickets', $id, $fields);
        $t = ['id' => $id] + $fields;
        $ref = $assignRef($t);
        $company = (string) ($client['name'] ?? '');

        $assignee = $assignTo !== '' ? $findUserByEmail($assignTo) : null;
        if (isStaffUser($assignee)) {
            $safeSend($assignTo, (string) $assignee['name'], "[{$ref}] New ticket by email: {$title}", Mail::render([
                'heading' => 'New ticket from email',
                'intro' => "{$fromName}" . ($company ? " from {$company}" : '') . ' emailed IT support. It is waiting in Triage.',
                'rows' => ['Reference' => $ref, 'Title' => $title, 'Company' => $company, 'From' => "{$fromName} <{$from}>"],
                'quote' => mb_strimwidth($description, 0, 1500, '…'),
                'button' => ['label' => 'Open ticket', 'url' => $portal . '/tickets/' . $id],
            ]), $inboxReplyTo());
            $fb->patchDoc('tickets', $id, ['assigneeNotifiedTo' => $assignTo]);
        }
        $reach = $requesterUid ? 'portal' : 'email';
        $safeSend($from, $fromName, "[{$ref}] We have received your request: {$title}", Mail::render($requesterCard([
            'heading' => 'We have received your request',
            'intro' => "Hi {$fromName},\nThanks for your email. We have logged it as {$ref}" . ($assignName !== '' ? " and {$assignName} will look after it" : '') . '. We will keep you updated by email.',
            'rows' => ['Reference' => $ref, 'Title' => $title, 'Status' => 'Received'],
            'button' => ['label' => 'Track your request', 'url' => $portal . '/portal/tickets/' . $id],
        ], $reach)), $inboxReplyTo());
    };

    foreach ((array) ($r['json']['value'] ?? []) as $m) {
        $label = 'Portal: not processed';
        try {
            $from = strtolower(trim((string) ($m['from']['emailAddress']['address'] ?? '')));
            $fromName = trim((string) ($m['from']['emailAddress']['name'] ?? '')) ?: $from;
            $subject = (string) ($m['subject'] ?? '');
            $imid = mb_substr((string) (($m['internetMessageId'] ?? '') ?: ($m['id'] ?? '')), 0, 500);
            $attachNote = !empty($m['hasAttachments']) ? "\n\n(This email had attachments; they are in the IT support mailbox.)" : '';

            if (!filter_var($from, FILTER_VALIDATE_EMAIL) || $from === $mb || ($mailFrom !== '' && $from === $mailFrom)
                || Inbox::isAutomated($from, $subject, (array) ($m['internetMessageHeaders'] ?? []))) {
                $label = 'Portal: ignored (automatic)';
                $counts['skipped']++;
            } else {
                // The From address can be forged. Staff are only trusted when
                // Microsoft 365 says the mail came from inside our tenant (or
                // passed DMARC); anyone whose mail failed DMARC is ignored.
                $auth = Inbox::senderAuth((array) ($m['internetMessageHeaders'] ?? []));
                $sender = $findUserByEmail($from);
                $senderActive = $sender !== null && ($sender['active'] ?? true) !== false;
                $senderStaff = isStaffUser($sender) && in_array($auth, ['internal', 'pass'], true);
                $senderClaimsStaff = isStaffUser($sender) && !$senderStaff;
                $senderCompanyUser = $senderActive && in_array($sender['role'] ?? '', COMPANY_ROLES, true) && !empty($sender['clientId']);
                $domain = Inbox::domainOf($from);
                $unique = (string) ($m['uniqueBody']['content'] ?? '');
                $full = (string) ($m['body']['content'] ?? '');

                $ref = Inbox::refFromSubject($subject);
                $t = $ref ? ($fb->whereEquals('tickets', 'ref', $ref, 2)[0] ?? null) : null;
                $handled = false;
                if ($auth === 'fail' || $senderClaimsStaff) {
                    error_log('[portal-api] mail_poll: unauthenticated sender ' . $from . ' (' . $auth . ')');
                    $label = 'Portal: sender not verified, no ticket';
                    $counts['skipped']++;
                    $handled = true;
                    $t = null;
                }
                $followUpOf = '';
                if ($t) {
                    $tClient = (string) ($t['clientId'] ?? '');
                    $allowed = $senderStaff
                        || $from === strtolower((string) ($t['requester'] ?? ''))
                        || in_array($from, array_map(fn ($o) => strtolower((string) $o), (array) ($t['observers'] ?? [])), true)
                        || ($senderCompanyUser && ($sender['clientId'] ?? '') === $tClient)
                        || ($tClient !== '' && in_array($domain, Inbox::domains((string) ($clientById[$tClient]['emailDomains'] ?? '')), true));
                    $closedLongAgo = in_array($t['status'] ?? '', ['Solved', 'Closed'], true) && tsSeconds($t['closedAt'] ?? null) < time() - 30 * 86400;
                    if ($allowed && !($closedLongAgo && !$senderStaff)) {
                        $text = Inbox::cleanReply($unique !== '' ? $unique : $full);
                        $addReply($t, $from, $fromName, $sender, $senderStaff, ($text !== '' ? $text : '(Empty reply)') . $attachNote, $imid);
                        $label = 'Portal: added to ' . $assignRef($t);
                        $counts['replies']++;
                        $handled = true;
                    } elseif ($allowed) {
                        $followUpOf = $assignRef($t);
                    }
                }
                if (!$handled) {
                    $client = $senderCompanyUser ? ($clientById[(string) $sender['clientId']] ?? null) : null;
                    if ($client && ($client['active'] ?? true) === false) {
                        $client = null;
                    }
                    $client ??= $senderStaff ? null : Inbox::companyForDomain($domain, $clients);
                    if ($senderStaff) {
                        $label = 'Portal: from staff, no ticket';
                        $counts['skipped']++;
                    } elseif (!$client) {
                        $label = 'Portal: unknown sender, no ticket';
                        $counts['skipped']++;
                    } else {
                        $text = Inbox::cleanBody($followUpOf !== '' && $unique !== '' ? $unique : $full);
                        $createFromEmail($client, $from, $fromName, $senderCompanyUser && ($sender['clientId'] ?? '') === $client['id'] ? (string) $sender['id'] : null, $subject, $text . $attachNote, $imid, $followUpOf);
                        $made = $fb->findOne('tickets', 'emailMessageId', $imid);
                        $label = 'Portal: ticket ' . ($made['ref'] ?? 'created');
                        $counts['created']++;
                    }
                }
            }
        } catch (Throwable $e) {
            error_log('[portal-api] mail_poll message: ' . $e->getMessage());
            $label = 'Portal: could not process';
        }
        try {
            Mail::graph('PATCH', "{$base}/messages/" . rawurlencode((string) ($m['id'] ?? '')), ['isRead' => true, 'categories' => [$label]]);
        } catch (Throwable $e) {
            error_log('[portal-api] mail_poll mark: ' . $e->getMessage());
        }
    }
    $saveState(['lastRunAt' => $now, 'lastOk' => true, 'lastError' => null, 'lastCounts' => $counts]
        + ($counts['created'] + $counts['replies'] > 0 ? ['lastActivityAt' => $now] : []));
    respond(['ok' => true] + $counts);
}

if ($action === 'password_reset') {
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        fail('Enter a valid email address.');
    }
    if (!RateLimit::hit('reset-ip', $ip, 30, 3600) || !RateLimit::hit('reset-email', $email, 3, 900)) {
        respond(['ok' => true]); // silently drop floods; same answer as success
    }
    // Send the link for the site the request came from (tickets or assets).
    $base = in_array(rtrim($origin, '/'), ['https://tickets.syseze.com', 'https://assets.syseze.com'], true) ? rtrim($origin, '/') : $portal;
    try {
        $user = $findUserByEmail($email);
        if ($user && ($user['active'] ?? true) === false) {
            respond(['ok' => true]); // deactivated: say nothing
        }
        $code = $fb->passwordResetCode($email);
        if ($code !== null) {
            $name = (string) (($user['name'] ?? '') ?: $email);
            $link = $base . '/reset-password?oobCode=' . rawurlencode($code);
            $safeSend($email, $name, 'Reset your SysEze password', Mail::render([
                'heading' => 'Reset your password',
                'intro' => "Hi {$name},\nWe received a request to reset the password for your SysEze IT Service Portal account ({$email}). Click the button below to choose a new password. The link works once and expires in 1 hour.",
                'button' => ['label' => 'Choose a new password', 'url' => $link],
                'footer' => 'If you did not ask for this, you can ignore this email — your password stays the same. Never share this link.',
            ]));
            $audit('user.password_reset_requested', $email, ['via' => 'self-service', 'site' => $base]);
        }
    } catch (Throwable $e) {
        error_log('[portal-api] password_reset: ' . $e->getMessage());
    }
    respond(['ok' => true]);
}

// ------------------------------------------------- public: self-registration
// Anyone can create a client login. The typed company name is matched to one
// of our companies; if it can't be matched the account waits ('pending')
// until an admin assigns it. Admins are emailed about every sign-up.
if ($action === 'register') {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
        fail('Method not allowed.', 405);
    }
    $name = trim(preg_replace('/\s+/', ' ', (string) ($body['name'] ?? '')));
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $company = trim(preg_replace('/\s+/', ' ', (string) ($body['company'] ?? '')));
    $phone = trim((string) ($body['phone'] ?? ''));
    $password = (string) ($body['password'] ?? '');
    if ($name === '' || mb_strlen($name) > 120) {
        fail('Enter your full name.');
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 200) {
        fail('Enter a valid email address.');
    }
    if (mb_strlen($company) < 2 || mb_strlen($company) > 150) {
        fail('Enter your company name.');
    }
    if (strlen($password) < 10 || strlen($password) > 128 || !preg_match('/[A-Za-z]/', $password) || !preg_match('/\d/', $password)) {
        fail('Use a password of at least 10 characters with letters and numbers.');
    }
    if (mb_strlen($phone) > 40) {
        $phone = mb_substr($phone, 0, 40);
    }

    // Counted only for well-formed sign-ups; generous because a whole office
    // often shares one IP address on launch day.
    if (!RateLimit::hit('register', $ip, 40, 3600)) {
        fail('Too many sign-ups from this network. Please try again in an hour.', 429);
    }
    $clients = array_values(array_filter($fb->listDocs('clients'), fn ($c) => ($c['active'] ?? true) !== false));
    $match = CompanyMatch::match($company, $email, $clients);

    try {
        $uid = $fb->createAuthUser($email, $password, $name);
    } catch (Throwable $e) {
        if (str_contains($e->getMessage(), 'EMAIL_EXISTS')) {
            fail('An account with this email already exists. Sign in, or use “Forgot password” to reset it.', 409);
        }
        if (str_contains($e->getMessage(), 'PASSWORD')) {
            fail('That password is too weak. Use at least 10 characters with letters and numbers.');
        }
        error_log('[portal-api] register auth: ' . $e->getMessage());
        fail('We could not create your account right now. Please try again.', 502);
    }
    try {
        $fb->createDoc('users', $uid, [
            'name' => $name,
            'email' => $email,
            'phone' => $phone,
            // Every sign-up waits for an admin or technician to approve it.
            // The matched company is only a suggestion for the approver.
            'role' => 'pending',
            'clientId' => '',
            'suggestedClientId' => $match ? $match['id'] : '',
            'requestedCompany' => $company,
            'active' => true,
            'mustChangePassword' => false,
            'createdAt' => Firebase::now(),
            'createdBy' => 'self-registration',
        ]);
    } catch (Throwable $e) {
        error_log('[portal-api] register profile: ' . $e->getMessage());
        try { $fb->deleteAuthUser($uid); } catch (Throwable) {}
        fail('We could not create your account right now. Please try again.', 502);
    }
    $audit('user.self_registered', $email, ['uid' => $uid, 'typedCompany' => $company, 'matchedClientId' => $match['id'] ?? null]);

    $admins = array_filter(array_map('trim', explode(',', (string) Config::env('ADMIN_REPORT_EMAIL', ''))));
    foreach ($admins as $to) {
        $safeSend($to, 'Admin', "Account waiting for approval: {$name}", Mail::render([
            'heading' => 'A new account is waiting for approval',
            'intro' => "{$name} registered on the Service Desk. They cannot sign in to raise requests until an admin or technician approves the account.",
            'rows' => ['Name' => $name, 'Email' => $email, 'Company typed' => $company, 'Suggested company' => $match ? (string) $match['name'] : 'No match — choose one when approving'],
            'button' => ['label' => 'Review and approve', 'url' => $portal . '/admin/users?tab=pending'],
            'footer' => 'If you do not recognise this person, deactivate their account in Users & access.',
        ]));
    }
    respond(['ok' => true, 'pending' => true]);
}

// --------------------------------------------------- authenticate caller
$authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
if (!preg_match('/^Bearer\s+(\S+)$/', $authHeader, $m)) {
    fail('Not signed in.', 401);
}
try {
    $claims = $fb->verifyIdToken($m[1]);
} catch (Throwable $e) {
    fail('Your session has expired. Please sign in again.', 401);
}
$callerUid = (string) $claims['sub'];
$caller = $fb->getDoc('users', $callerUid);
if (!$caller || ($caller['active'] ?? true) === false) {
    fail('Access denied.', 403);
}
$callerEmail = strtolower((string) ($claims['email'] ?? $caller['email'] ?? ''));
$callerIsStaff = isStaffUser($caller);
$callerIsAdmin = ($caller['role'] ?? '') === 'admin';

if (!RateLimit::hit('user', $callerUid, 60, 600)) {
    fail('Too many requests. Please wait a few minutes.', 429);
}

// ------------------------------------------------------------ actions
switch ($action) {

    // ---------------------------------------------------------------- notify
    case 'notify': {
        $event = (string) ($body['event'] ?? '');
        $ticketId = (string) ($body['ticketId'] ?? '');
        $t = $fb->getDoc('tickets', $ticketId);
        if (!$t) {
            fail('Ticket not found.', 404);
        }
        $isRequester = ($t['requesterUid'] ?? null) === $callerUid || strtolower((string) ($t['requester'] ?? '')) === $callerEmail;
        if (!$callerIsStaff && !$isRequester) {
            fail('Access denied.', 403);
        }

        $ref = $assignRef($t);
        $company = $clientName($t['clientId'] ?? null);
        $staffUrl = $portal . '/tickets/' . $ticketId;
        $clientUrl = $portal . '/portal/tickets/' . $ticketId;
        $requesterEmail = strtolower((string) ($t['requester'] ?? ''));
        $requesterName = (string) ($t['requesterName'] ?? $requesterEmail);
        $assigneeEmail = strtolower((string) ($t['assignedTo'] ?? ''));
        $assignee = $assigneeEmail ? $findUserByEmail($assigneeEmail) : null;
        $requesterUser = !empty($t['requesterUid']) ? $fb->getDoc('users', (string) $t['requesterUid']) : null;
        // 'portal' (has a login), 'email' (emailed in, no login) or '' (don't email).
        $reach = $requesterReach($t);
        $requesterIsClient = $reach !== '';
        $replyTo = $inboxReplyTo();
        $sent = 0;

        $ticketRows = [
            'Reference' => $ref,
            'Company' => $company,
            'Requester' => $requesterName,
            'Category' => (string) ($t['category'] ?? ''),
            'Priority' => (string) ($t['priority'] ?? ''),
        ];

        switch ($event) {
            case 'ticket_created':
                if (!empty($t['notifiedCreatedAt'])) {
                    respond(['ok' => true, 'sent' => 0]);
                }
                $fb->patchDoc('tickets', $ticketId, ['notifiedCreatedAt' => Firebase::now()]);
                if (isStaffUser($assignee) && $assigneeEmail !== $callerEmail) {
                    $sent += $safeSend($assigneeEmail, (string) $assignee['name'], "[{$ref}] New ticket: {$t['title']}", Mail::render([
                        'heading' => 'New ticket assigned to you',
                        'intro' => "{$requesterName}" . ($company ? " from {$company}" : '') . ' raised a new request.',
                        'rows' => ['Title' => (string) $t['title']] + $ticketRows,
                        'quote' => mb_strimwidth((string) ($t['description'] ?? ''), 0, 1500, '…'),
                        'button' => ['label' => 'Open ticket', 'url' => $staffUrl],
                    ]), $replyTo ?? $requesterEmail) ? 1 : 0;
                }
                if ($requesterIsClient) {
                    if ($assigneeEmail !== '') {
                        $fb->patchDoc('tickets', $ticketId, ['assigneeNotifiedTo' => $assigneeEmail]);
                    }
                    $sent += $safeSend($requesterEmail, $requesterName, "[{$ref}] We have received your request", Mail::render($requesterCard([
                        'heading' => 'We have received your request',
                        'intro' => "Hi {$requesterName},\nThanks for getting in touch. Your request has been logged" . (!empty($t['assignedToName']) ? " and assigned to {$t['assignedToName']}" : '') . '. We will keep you updated by email.',
                        'rows' => ['Reference' => $ref, 'Title' => (string) $t['title'], 'Status' => 'Received'],
                        'button' => ['label' => 'Track your request', 'url' => $clientUrl],
                    ], $reach)), $replyTo) ? 1 : 0;
                }
                break;

            case 'ticket_assigned':
                if (!$callerIsStaff) {
                    fail('Access denied.', 403);
                }
                if (isStaffUser($assignee) && $assigneeEmail !== $callerEmail) {
                    $sent += $safeSend($assigneeEmail, (string) $assignee['name'], "[{$ref}] Assigned to you: {$t['title']}", Mail::render([
                        'heading' => 'A ticket has been assigned to you',
                        'intro' => ($caller['name'] ?? $callerEmail) . ' assigned this ticket to you.',
                        'rows' => ['Title' => (string) $t['title'], 'Status' => (string) $t['status']] + $ticketRows,
                        'button' => ['label' => 'Open ticket', 'url' => $staffUrl],
                    ])) ? 1 : 0;
                }
                if ($requesterIsClient && isStaffUser($assignee) && ($t['assigneeNotifiedTo'] ?? '') !== $assigneeEmail) {
                    $fb->patchDoc('tickets', $ticketId, ['assigneeNotifiedTo' => $assigneeEmail]);
                    $techName = (string) (($t['assignedToName'] ?? '') ?: ($assignee['name'] ?? 'a technician'));
                    $sent += $safeSend($requesterEmail, $requesterName, "[{$ref}] {$techName} is now handling your request", Mail::render($requesterCard([
                        'heading' => 'Your request has been assigned',
                        'intro' => "Hi {$requesterName},\n{$techName} from our IT team is now looking after your request and will be in touch.",
                        'rows' => ['Reference' => $ref, 'Title' => (string) $t['title'], 'Technician' => $techName, 'Status' => 'In progress'],
                        'button' => ['label' => 'Track your request', 'url' => $clientUrl],
                    ], $reach)), $replyTo) ? 1 : 0;
                }
                break;

            case 'ticket_closed':
                if (!$callerIsStaff) {
                    fail('Access denied.', 403);
                }
                $res = RESOLUTIONS[(string) ($t['resolution'] ?? '')] ?? null;
                if ($res) {
                    // New flow: tell the requester how it ended, right away.
                    // The rating request follows a day later (scheduled_jobs).
                    if (($t['status'] ?? '') !== 'Closed' || tsSeconds($t['closeNotifiedAt'] ?? null) >= tsSeconds($t['closedAt'] ?? null)) {
                        respond(['ok' => true, 'sent' => 0]);
                    }
                    $fb->patchDoc('tickets', $ticketId, ['closeNotifiedAt' => Firebase::now()]);
                    if ($requesterIsClient) {
                        $good = $res[1];
                        $tech = (string) (($t['closedByName'] ?? '') ?: ($caller['name'] ?? '') ?: 'Our technician');
                        $sent += $safeSend($requesterEmail, $requesterName, "[{$ref}] " . ($good ? 'Completed' : "Closed ({$res[0]})") . ": {$t['title']}", Mail::render($requesterCard([
                            'heading' => $good ? 'Your request is complete' : 'Your request has been closed',
                            'intro' => "Hi {$requesterName},\n{$tech} has closed your request as \u{201C}{$res[0]}\u{201D}. Their note is below.",
                            'rows' => ['Reference' => $ref, 'Title' => (string) $t['title'], 'Outcome' => $res[0], 'Closed by' => $tech],
                            'quote' => mb_strimwidth((string) ($t['resolutionNote'] ?? ''), 0, 3000, '…'),
                            'button' => ['label' => 'View your request', 'url' => $clientUrl],
                            'secondary' => ['label' => $good ? 'Not fixed? Reopen' : 'Still need help? Reopen', 'url' => $clientUrl],
                        ], $reach)), $replyTo ?? ($assigneeEmail ?: null)) ? 1 : 0;
                    }
                    break;
                }
                // Legacy one-step resolve (tickets closed before resolutions existed).
                if (!in_array($t['status'] ?? '', ['Solved', 'Closed'], true) || !empty($t['feedbackRequestedAt']) || !empty($t['rating'])) {
                    respond(['ok' => true, 'sent' => 0]);
                }
                if ($reach === 'portal') {
                    $fb->patchDoc('tickets', $ticketId, ['feedbackRequestedAt' => Firebase::now()]);
                    $rateUrl = $clientUrl . '?rate=1';
                    $sent += $safeSend($requesterEmail, $requesterName, "[{$ref}] Resolved — how did we do?", Mail::render([
                        'heading' => 'Your request has been resolved',
                        'intro' => "Hi {$requesterName},\n" . (($t['assignedToName'] ?? '') ?: 'Our technician') . " has marked your request as resolved. We would love to know how we did — it only takes a few seconds.",
                        'rows' => ['Reference' => $ref, 'Title' => (string) $t['title']],
                        'button' => ['label' => '★★★★★  Rate our support', 'url' => $rateUrl],
                        'secondary' => ['label' => 'Not fixed? Reopen', 'url' => $clientUrl],
                    ])) ? 1 : 0;
                }
                break;

            case 'ticket_reopened':
                if (isStaffUser($assignee) && $assigneeEmail !== $callerEmail) {
                    $sent += $safeSend($assigneeEmail, (string) $assignee['name'], "[{$ref}] Reopened: {$t['title']}", Mail::render([
                        'heading' => 'Ticket reopened',
                        'intro' => ($caller['name'] ?? $callerEmail) . ' reopened this ticket.',
                        'rows' => ['Title' => (string) $t['title']] + $ticketRows,
                        'button' => ['label' => 'Open ticket', 'url' => $staffUrl],
                    ])) ? 1 : 0;
                }
                break;

            case 'ticket_rated':
                if (!$isRequester || empty($t['rating']) || !empty($t['ratingNotifiedAt'])) {
                    respond(['ok' => true, 'sent' => 0]);
                }
                $fb->patchDoc('tickets', $ticketId, ['ratingNotifiedAt' => Firebase::now()]);
                if (isStaffUser($assignee)) {
                    $stars = str_repeat('★', (int) $t['rating']) . str_repeat('☆', 5 - (int) $t['rating']);
                    $sent += $safeSend($assigneeEmail, (string) $assignee['name'], "[{$ref}] Rated {$t['rating']}/5 by {$requesterName}", Mail::render([
                        'heading' => "New rating: {$stars}",
                        'intro' => "{$requesterName} rated the support on this ticket.",
                        'rows' => ['Title' => (string) $t['title'], 'Rating' => "{$t['rating']} / 5"] + $ticketRows,
                        'quote' => (string) ($t['feedback'] ?? ''),
                        'button' => ['label' => 'Open ticket', 'url' => $staffUrl],
                    ])) ? 1 : 0;
                }
                break;

            case 'comment_added': {
                $commentId = (string) ($body['commentId'] ?? '');
                $c = $fb->getDoc('ticketComments', $commentId);
                if (!$c || ($c['ticketId'] ?? '') !== $ticketId || strtolower((string) ($c['authorEmail'] ?? '')) !== $callerEmail
                    || ($c['type'] ?? '') !== 'followup' || !empty($c['notifiedAt'])
                    || strtotime((string) ($c['createdAt'] ?? '')) < time() - 900) {
                    respond(['ok' => true, 'sent' => 0]);
                }
                $fb->patchDoc('ticketComments', $commentId, ['notifiedAt' => Firebase::now()]);
                $public = ($c['visibility'] ?? 'public') === 'public';
                if ($callerIsStaff && $public && $requesterIsClient && $requesterEmail !== $callerEmail) {
                    $sent += $safeSend($requesterEmail, $requesterName, "[{$ref}] New reply: {$t['title']}", Mail::render($requesterCard([
                        'heading' => ($caller['name'] ?? 'Your technician') . ' replied to your request',
                        'rows' => ['Reference' => $ref, 'Title' => (string) $t['title']],
                        'quote' => mb_strimwidth((string) $c['content'], 0, 3000, '…'),
                        'button' => ['label' => 'View and reply', 'url' => $clientUrl],
                        'footer' => 'Please reply in the portal so your technician sees it straight away.',
                    ], $reach)), $replyTo) ? 1 : 0;
                } elseif ($isRequester && !$callerIsStaff && isStaffUser($assignee)) {
                    $sent += $safeSend($assigneeEmail, (string) $assignee['name'], "[{$ref}] {$requesterName} replied: {$t['title']}", Mail::render([
                        'heading' => "{$requesterName} replied",
                        'rows' => ['Title' => (string) $t['title']] + $ticketRows,
                        'quote' => mb_strimwidth((string) $c['content'], 0, 3000, '…'),
                        'button' => ['label' => 'Open ticket', 'url' => $staffUrl],
                    ]), $replyTo ?? $requesterEmail) ? 1 : 0;
                }
                break;
            }

            default:
                fail('Unknown event.');
        }
        respond(['ok' => true, 'sent' => $sent]);
    }

    // --------------------------------------------------------- send_approval
    case 'send_approval': {
        if (!$callerIsStaff) {
            fail('Access denied.', 403);
        }
        $id = (string) ($body['approvalId'] ?? '');
        if (!preg_match('/^[a-f0-9]{48}$/', $id)) {
            fail('Not found.', 404);
        }
        $a = $fb->getDoc('approvals', $id);
        if (!$a) {
            fail('Not found.', 404);
        }
        if (($a['status'] ?? '') !== 'pending') {
            fail('This approval has already been decided.', 409);
        }
        if (!empty($a['emailedAt']) && strtotime((string) $a['emailedAt']) > time() - 120) {
            fail('An email was sent less than 2 minutes ago. Please wait before resending.', 429);
        }
        if (!Config::mailConfigured()) {
            fail('Email is not configured on the server.', 503);
        }
        // Separation of duties: the person who raised the ticket (or the
        // technician asking) can never be the one who approves it.
        $approverEmail = strtolower(trim((string) ($a['approverEmail'] ?? '')));
        $tk = $fb->getDoc('tickets', (string) ($a['ticketId'] ?? ''));
        if ($approverEmail === strtolower((string) ($tk['requester'] ?? '')) || $approverEmail === strtolower((string) ($a['requestedBy'] ?? ''))) {
            fail('The approver must be someone other than the person who raised the request.', 422);
        }
        if (!$approverAllowed($a)) {
            fail('The approver must be a user of this company (or its named approver). Choose them from the list.', 422);
        }
        $url = $portal . '/approve/' . $approvalKey($id);
        $cost = approvalCost($a);
        $type = (string) (($a['requestType'] ?? '') ?: 'Approval');
        $forWho = trim((string) ($a['requesterName'] ?? '') . (!empty($a['clientName']) ? ", {$a['clientName']}" : ''), ', ');
        $html = Mail::render([
            'heading' => "Approval needed: {$a['item']}",
            'intro' => 'Hi ' . (($a['approverName'] ?? '') ?: 'there') . ",\n" . ($a['requestedByName'] ?? 'Our IT technician') . ' is asking for your approval' . ($forWho ? " on behalf of {$forWho}" : '') . '. Everything you need is below — just press Approve or Reject.',
            'rows' => array_filter([
                'Request type' => $type,
                'Request' => (string) $a['item'],
                'Cost' => $cost, // only shown on older requests that had one
                'Requested by' => $forWho,
                'Ticket' => ($a['ticketRef'] ?? '') . ' — ' . ($a['ticketTitle'] ?? ''),
                'IT technician' => (string) ($a['requestedByName'] ?? ''),
            ]),
            // What the user wrote when raising the request.
            'quote' => trim((string) ($a['ticketDescription'] ?? '')) !== ''
                ? mb_strimwidth((string) $a['ticketDescription'], 0, 1500, '…')
                : (string) ($a['notes'] ?? ''),
            'button' => ['label' => '✓  Approve', 'url' => $url . '?d=approve'],
            'buttonColor' => '#059669',
            'secondary' => ['label' => '✕  Reject', 'url' => $url . '?d=reject'],
            'footer' => 'No login is needed. This link is personal to you and expires in 14 days. Reply to this email to ask the technician a question.',
        ]);
        $subject = "Approval needed: {$type} — {$a['item']}" . ($cost ? " ({$cost})" : '') . ' [' . ($a['ticketRef'] ?? '') . ']';
        if (!$safeSend((string) $a['approverEmail'], (string) $a['approverName'], $subject, $html, (string) ($a['requestedBy'] ?? ''))) {
            fail('The email could not be sent. Check the email settings on the server.', 502);
        }
        $firstSend = empty($a['emailedAt']);
        $fb->patchDoc('approvals', $id, ['emailedAt' => Firebase::now()]);
        if ($firstSend) {
            $t = $fb->getDoc('tickets', (string) ($a['ticketId'] ?? ''));
            $reach = $t ? $requesterReach($t) : '';
            if ($reach !== '') {
                $reqUser = !empty($t['requesterUid']) ? $fb->getDoc('users', (string) $t['requesterUid']) : null;
                $reqEmail = strtolower((string) ($t['requester'] ?? $reqUser['email'] ?? ''));
                $reqName = (string) (($t['requesterName'] ?? '') ?: ($reqUser['name'] ?? '') ?: $reqEmail);
                $safeSend($reqEmail, $reqName, '[' . ($a['ticketRef'] ?? '') . '] Waiting for approval', Mail::render($requesterCard([
                    'heading' => 'Your request is waiting for approval',
                    'intro' => "Hi {$reqName},\nTo go ahead with your request we need approval for the item below. We have sent it to " . (($a['approverName'] ?? '') ?: 'your approver') . '. We will let you know as soon as they decide.',
                    'rows' => ['Reference' => (string) ($a['ticketRef'] ?? ''), 'Request' => (string) ($a['ticketTitle'] ?? ''), 'Item' => (string) $a['item'], 'Approver' => (string) ($a['approverName'] ?? ''), 'Status' => 'Awaiting approval'],
                    'button' => ['label' => 'View your ticket', 'url' => $portal . '/portal/tickets/' . $t['id']],
                ], $reach)), $inboxReplyTo());
            }
        }
        respond(['ok' => true]);
    }

    // ---------------------------------------------------------- set_password
    case 'set_password': {
        if (!$callerIsStaff) {
            fail('Access denied.', 403);
        }
        $uid = (string) ($body['uid'] ?? '');
        if ($uid === $callerUid) {
            fail('Use My account to change your own password.');
        }
        $target = $fb->getDoc('users', $uid);
        if (!$target) {
            fail('User not found.', 404);
        }
        // Technicians/helpdesk may only reset client users; admins anyone.
        // Company managers can see their company's inventory, so only admins
        // and technicians (who already have inventory access) may reset them.
        $targetRole = (string) ($target['role'] ?? '');
        $callerTech = in_array($caller['role'] ?? '', ['agent', 'standard'], true);
        if (!$callerIsAdmin && !($targetRole === 'client' || ($targetRole === 'manager' && $callerTech))) {
            fail('Only an administrator can reset a staff password.', 403);
        }
        $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
        $pw = '';
        for ($i = 0; $i < 12; $i++) {
            $pw .= $alphabet[random_int(0, strlen($alphabet) - 1)];
        }
        $pw .= (string) random_int(10, 99);
        try {
            $fb->updateAuthUser($uid, ['password' => $pw, 'validSince' => (string) time()]);
            $fb->patchDoc('users', $uid, ['mustChangePassword' => true]);
        } catch (Throwable $e) {
            error_log('[portal-api] set_password: ' . $e->getMessage());
            fail('Could not reset the password (check the service account permissions).', 502);
        }
        $audit('user.password_reset', $callerEmail, ['uid' => $uid, 'email' => $target['email'] ?? '', 'method' => 'temporary']);
        respond(['ok' => true, 'password' => $pw]);
    }

    // ---------------------------------------------------------- set_disabled
    // ------------------------------------------- approve / decline sign-ups
    // Admins and technicians decide on self-registered accounts.
    case 'approve_account': {
        if (!$callerIsStaff) {
            fail('Access denied.', 403);
        }
        $uid = (string) ($body['uid'] ?? '');
        $target = $fb->getDoc('users', $uid);
        if (!$target || ($target['role'] ?? '') !== 'pending' || ($target['active'] ?? true) === false) {
            fail('This account is no longer waiting for approval.', 409);
        }
        $clientId = (string) ($body['clientId'] ?? '');
        $client = $clientId !== '' ? $fb->getDoc('clients', $clientId) : null;
        if (!$client || ($client['active'] ?? true) === false) {
            fail('Choose the company this person belongs to.');
        }
        $fb->patchDoc('users', $uid, [
            'role' => 'client',
            'clientId' => $clientId,
            'approvedAt' => Firebase::now(),
            'approvedBy' => $callerEmail,
            'approvedByName' => (string) ($caller['name'] ?? $callerEmail),
        ]);
        $audit('user.approved', $callerEmail, ['uid' => $uid, 'email' => $target['email'] ?? '', 'clientId' => $clientId]);
        $uName = (string) (($target['name'] ?? '') ?: $target['email']);
        $safeSend((string) $target['email'], $uName, 'Your SysEze Service Desk account is approved', Mail::render([
            'heading' => 'Your account is approved',
            'intro' => "Hi {$uName},\nYour Service Desk account has been approved. You can now sign in with the email and password you registered with, and raise requests or report issues.",
            'rows' => ['Email' => (string) $target['email'], 'Company' => (string) ($client['name'] ?? '')],
            'button' => ['label' => 'Sign in', 'url' => $portal . '/login'],
        ]));
        respond(['ok' => true]);
    }

    case 'decline_account': {
        if (!$callerIsStaff) {
            fail('Access denied.', 403);
        }
        $uid = (string) ($body['uid'] ?? '');
        $target = $fb->getDoc('users', $uid);
        if (!$target || ($target['role'] ?? '') !== 'pending') {
            fail('This account is no longer waiting for approval.', 409);
        }
        $fb->patchDoc('users', $uid, [
            'active' => false,
            'declinedAt' => Firebase::now(),
            'declinedBy' => $callerEmail,
        ]);
        try {
            $fb->updateAuthUser($uid, ['disableUser' => true, 'validSince' => (string) time()]);
        } catch (Throwable $e) {
            error_log('[portal-api] decline_account disable: ' . $e->getMessage());
        }
        $audit('user.declined', $callerEmail, ['uid' => $uid, 'email' => $target['email'] ?? '']);
        respond(['ok' => true]);
    }

    // Permanently removes a deactivated account (login + profile) so the
    // same email can register again. Tickets they raised keep their name
    // and email. Admins only, and only for deactivated accounts.
    case 'delete_account': {
        if (!$callerIsAdmin) {
            fail('Access denied.', 403);
        }
        $uid = (string) ($body['uid'] ?? '');
        if ($uid === $callerUid) {
            fail('You cannot delete your own account.');
        }
        $target = $fb->getDoc('users', $uid);
        if (!$target) {
            fail('User not found.', 404);
        }
        if (($target['active'] ?? true) !== false) {
            fail('Deactivate the account first, then delete it.', 409);
        }
        try {
            $fb->deleteAuthUser($uid);
        } catch (Throwable $e) {
            if (!str_contains($e->getMessage(), 'USER_NOT_FOUND')) {
                error_log('[portal-api] delete_account auth: ' . $e->getMessage());
                fail('Could not delete the login. Please try again.', 502);
            }
        }
        $fb->deleteDoc('users', $uid);
        $audit('user.deleted', $callerEmail, ['uid' => $uid, 'email' => $target['email'] ?? '', 'role' => $target['role'] ?? '']);
        respond(['ok' => true]);
    }

    case 'set_disabled': {
        if (!$callerIsAdmin) {
            fail('Access denied.', 403);
        }
        $uid = (string) ($body['uid'] ?? '');
        $disabled = (bool) ($body['disabled'] ?? true);
        if ($uid === $callerUid) {
            fail('You cannot disable your own account.');
        }
        if (!$fb->getDoc('users', $uid)) {
            fail('User not found.', 404);
        }
        $changes = ['disableUser' => $disabled];
        if ($disabled) {
            $changes['validSince'] = (string) time(); // revoke existing sessions
        }
        try {
            $fb->updateAuthUser($uid, $changes);
        } catch (Throwable $e) {
            fail('Could not update the login (check the service account permissions).', 502);
        }
        $audit($disabled ? 'user.login_disabled' : 'user.login_enabled', $callerEmail, ['uid' => $uid]);
        respond(['ok' => true]);
    }

    // ------------------------------------------------------- approval_link
    // A staff member needs the approver's link to send it themselves (the
    // email failed). They get a fresh link; it is recorded on the ticket so
    // nobody can quietly approve their own request with it.
    case 'approval_link': {
        if (!$callerIsStaff) {
            fail('Access denied.', 403);
        }
        $id = (string) ($body['approvalId'] ?? '');
        $a = preg_match('/^[a-f0-9]{48}$/', $id) ? $fb->getDoc('approvals', $id) : null;
        if (!$a || ($a['status'] ?? '') !== 'pending') {
            fail('This approval is no longer waiting for a decision.', 409);
        }
        if (!$approverAllowed($a)) {
            fail('The approver must be a user of this company (or its named approver).', 422);
        }
        $url = $portal . '/approve/' . $approvalKey($id);
        $audit('approval.link_shared', $callerEmail, ['approvalId' => $id, 'ticketId' => $a['ticketId'] ?? '']);
        try {
            $fb->addDoc('ticketComments', [
                'ticketId' => (string) ($a['ticketId'] ?? ''),
                'type' => 'system',
                'content' => 'Approval link for "' . ($a['item'] ?? '') . '" copied by ' . (($caller['name'] ?? '') ?: $callerEmail) . ' to send to ' . ($a['approverName'] ?? 'the approver') . ' manually.',
                'authorEmail' => 'system',
                'authorName' => 'SysEze Service Desk',
                'visibility' => 'internal',
                'createdAt' => Firebase::now(),
            ]);
        } catch (Throwable $e) {
            error_log('[portal-api] approval_link comment: ' . $e->getMessage());
        }
        respond(['ok' => true, 'url' => $url]);
    }

    // ---------------------------------------------------------- log_signin
    // ---------------------------------------- reset_tickets (admin, one-time)
    // Go-live clean-up: deletes every ticket with its replies/history and
    // approvals, and resets the per-company counters so numbering starts
    // again at 001. Admin only, and the admin must type RESET.
    case 'reset_tickets': {
        if (!$callerIsAdmin) {
            fail('Access denied.', 403);
        }
        if (($body['confirm'] ?? '') !== 'RESET') {
            fail('Type RESET to confirm.');
        }
        @set_time_limit(600);
        $deleted = [];
        try {
            foreach (['ticketComments', 'approvals', 'approvalKeys', 'tickets', 'counters'] as $col) {
                $deleted[$col] = 0;
                foreach ($fb->listDocs($col) as $d) {
                    $fb->deleteDoc($col, (string) $d['id']);
                    $deleted[$col]++;
                }
            }
        } catch (Throwable $e) {
            error_log('[portal-api] reset_tickets: ' . $e->getMessage());
            $audit('tickets.reset_partial', $callerEmail, $deleted);
            fail('The reset stopped part-way. Run it again to finish.', 500);
        }
        $audit('tickets.reset', $callerEmail, $deleted);
        respond(['ok' => true, 'deleted' => $deleted]);
    }

    // ------------------------------------------------- inbox_status (admin)
    case 'inbox_status': {
        if (!$callerIsAdmin) {
            fail('Access denied.', 403);
        }
        $i = $inboxSettings();
        $st = $fb->getDoc('serverState', 'inbox') ?? [];
        respond(['ok' => true, 'on' => $i['on'], 'graph' => Config::graphConfigured(), 'mailbox' => $i['mailbox'],
            'lastRunAt' => $st['lastRunAt'] ?? null, 'lastOk' => $st['lastOk'] ?? null, 'lastError' => $st['lastError'] ?? null,
            'lastCounts' => $st['lastCounts'] ?? null, 'lastActivityAt' => $st['lastActivityAt'] ?? null, 'since' => ($st['mailbox'] ?? '') === $i['mailbox'] ? ($st['since'] ?? null) : null]);
    }

    case 'log_signin': {
        $logSignin(['outcome' => 'success', 'uid' => $callerUid, 'email' => $callerEmail, 'name' => (string) ($caller['name'] ?? ''), 'role' => (string) ($caller['role'] ?? '')]);
        respond(['ok' => true]);
    }

    // ===================================================== asset documents
    // Files (onboarding forms, signed sheets, photos…) attached to an asset.
    // Stored on this server outside the web root (private config folder,
    // deny-all); metadata in assetDocuments. Technicians/admins upload; the
    // company's managers can view/download; only an admin or the uploader
    // can delete. Files are only ever served through this API.
    case 'asset_doc_upload':
    case 'asset_doc_download':
    case 'asset_doc_delete': {
        $role = (string) ($caller['role'] ?? '');
        $canInv = in_array($role, ['admin', 'agent', 'standard'], true);
        $docTypes = [
            'pdf' => 'application/pdf',
            'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'gif' => 'image/gif', 'heic' => 'image/heic',
            'doc' => 'application/msword',
            'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'xls' => 'application/vnd.ms-excel',
            'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'csv' => 'text/csv', 'txt' => 'text/plain',
        ];
        $base = (string) (Config::env('ASSET_FILES_DIR', '') ?: (Config::dir() ? Config::dir() . '/asset-files' : ''));
        if ($base === '' || !class_exists('finfo')) {
            fail('File storage is not available on the server.', 503);
        }
        $pathFor = fn (string $id) => $base . '/' . $id . '.bin';

        if ($action === 'asset_doc_upload') {
            if (!$canInv) {
                fail('Access denied.', 403);
            }
            if (!RateLimit::hit('doc_upload', $callerUid, 60, 3600)) {
                fail('Too many uploads. Please try again later.', 429);
            }
            $assetId = mb_substr(trim((string) ($_POST['assetId'] ?? '')), 0, 60);
            $asset = $assetId !== '' ? $fb->getDoc('assets', $assetId) : null;
            if (!$asset) {
                fail('Asset not found.', 404);
            }
            $f = $_FILES['file'] ?? null;
            if (!$f || ($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_uploaded_file((string) $f['tmp_name'])) {
                fail(($f['error'] ?? 0) === UPLOAD_ERR_INI_SIZE || ($f['error'] ?? 0) === UPLOAD_ERR_FORM_SIZE ? 'That file is too large.' : 'The file did not arrive. Please try again.');
            }
            if ((int) $f['size'] > 20 * 1024 * 1024) {
                fail('Files can be up to 20 MB.');
            }
            $orig = (string) $f['name'];
            $ext = strtolower(pathinfo($orig, PATHINFO_EXTENSION));
            if (!isset($docTypes[$ext])) {
                fail('Allowed files: PDF, photos (JPG, PNG, HEIC, WebP), Word, Excel, CSV and text.');
            }
            // The content must match what the name says (no disguised files).
            $sniff = (new finfo(FILEINFO_MIME_TYPE))->file((string) $f['tmp_name']) ?: '';
            $okSniff = match (true) {
                $ext === 'pdf' => $sniff === 'application/pdf',
                in_array($ext, ['jpg', 'jpeg', 'png', 'webp', 'gif'], true) => in_array($sniff, ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], true),
                $ext === 'heic' => in_array($sniff, ['image/heic', 'image/heif', 'application/octet-stream'], true),
                in_array($ext, ['docx', 'xlsx'], true) => in_array($sniff, ['application/zip', 'application/octet-stream', $docTypes[$ext]], true),
                in_array($ext, ['doc', 'xls'], true) => in_array($sniff, ['application/msword', 'application/vnd.ms-excel', 'application/CDFV2', 'application/x-ole-storage', 'application/octet-stream'], true),
                default => str_starts_with($sniff, 'text/') || $sniff === 'application/csv',
            };
            if (!$okSniff) {
                fail('That file does not look like a real ' . strtoupper($ext) . ' file.');
            }
            if (!is_dir($base) && !@mkdir($base, 0750, true)) {
                error_log('[portal-api] cannot create ' . $base);
                fail('File storage is not available on the server.', 503);
            }
            if (!is_file($base . '/.htaccess')) {
                @file_put_contents($base . '/.htaccess', "Require all denied\n");
            }
            $id = bin2hex(random_bytes(12));
            if (!move_uploaded_file((string) $f['tmp_name'], $pathFor($id))) {
                fail('Could not save the file.', 500);
            }
            $name = preg_replace('/[\x00-\x1F\x7F\/\\\\]+/u', '_', mb_substr($orig, 0, 150)) ?: ('document.' . $ext);
            $fb->createDoc('assetDocuments', $id, [
                'assetId' => $assetId,
                'clientId' => (string) ($asset['clientId'] ?? ''),
                'assetTag' => (string) ($asset['assetTag'] ?? ''),
                'name' => $name,
                'ext' => $ext,
                'contentType' => $docTypes[$ext],
                'size' => (int) $f['size'],
                'note' => mb_substr(trim((string) ($_POST['note'] ?? '')), 0, 200),
                'uploadedBy' => $callerEmail,
                'uploadedByName' => (string) ($caller['name'] ?? $callerEmail),
                'uploadedAt' => Firebase::now(),
            ]);
            try {
                $fb->addDoc('activityLog', ['assetId' => $assetId, 'clientId' => (string) ($asset['clientId'] ?? ''), 'action' => 'Added a document to', 'changedBy' => $callerEmail, 'changes' => ['document' => ['before' => null, 'after' => $name]], 'timestamp' => Firebase::now()]);
            } catch (Throwable $e) {
                error_log('[portal-api] doc activity: ' . $e->getMessage());
            }
            respond(['ok' => true, 'id' => $id]);
        }

        $id = preg_replace('/[^a-f0-9]/', '', (string) ($body['id'] ?? ''));
        $doc = $id !== '' ? $fb->getDoc('assetDocuments', $id) : null;
        if (!$doc) {
            fail('Document not found.', 404);
        }
        $mine = $role === 'manager' && ($caller['clientId'] ?? '') !== '' && ($caller['clientId'] ?? '') === ($doc['clientId'] ?? null);

        if ($action === 'asset_doc_delete') {
            if (!$callerIsAdmin && !($canInv && ($doc['uploadedBy'] ?? '') === $callerEmail)) {
                fail('Only an administrator or the person who uploaded it can delete this.', 403);
            }
            @unlink($pathFor($id));
            $fb->deleteDoc('assetDocuments', $id);
            $audit('asset.document_deleted', $callerEmail, ['id' => $id, 'assetId' => $doc['assetId'] ?? '', 'name' => $doc['name'] ?? '']);
            respond(['ok' => true]);
        }

        // asset_doc_download
        if (!$canInv && !$mine) {
            fail('Document not found.', 404);
        }
        $file = $pathFor($id);
        if (!is_file($file)) {
            fail('The file is missing on the server.', 404);
        }
        $type = $docTypes[(string) ($doc['ext'] ?? '')] ?? 'application/octet-stream';
        $fname = (string) ($doc['name'] ?? 'document');
        header('Content-Type: ' . $type);
        header('Content-Length: ' . filesize($file));
        header("Content-Disposition: attachment; filename=\"" . preg_replace('/[^A-Za-z0-9._ -]/', '_', $fname) . "\"; filename*=UTF-8''" . rawurlencode($fname));
        header("Content-Security-Policy: default-src 'none'; sandbox");
        readfile($file);
        exit;
    }

    // ======================================================= password vault
    // Entries (vaultEntries) hold only descriptive fields; the password and
    // notes are AES-256-GCM ciphertext in vaultSecrets, which no browser can
    // read. Admins can reveal any time. Technicians ask for a company and,
    // once another admin/technician approves, can reveal that company's
    // passwords for 24 hours. Company managers ask for one password and may
    // reveal it once (it hides after 10 minutes); the approval must be used
    // within 24 hours. Every reveal is written to vaultAudit.
    case 'vault_save':
    case 'vault_delete':
    case 'vault_request':
    case 'vault_decide':
    case 'vault_reveal': {
        $role = (string) ($caller['role'] ?? '');
        $canVault = in_array($role, ['admin', 'agent', 'standard'], true);
        $isManager = $role === 'manager';
        if (!$canVault && !$isManager) {
            fail('Access denied.', 403);
        }
        if (!Vault::configured()) {
            fail('The password vault is not set up on the server yet (VAULT_KEY).', 503);
        }
        $assetsBase = rtrim((string) Config::env('ASSETS_URL', 'https://assets.syseze.com'), '/');
        $callerName = (string) (($caller['name'] ?? '') ?: $callerEmail);
        $str = fn (string $k, int $max) => mb_substr(trim((string) ($body[$k] ?? '')), 0, $max);
        $newId = fn () => bin2hex(random_bytes(10));
        $now = Firebase::now();
        $vaultAudit = function (string $what, array $details) use ($fb, $callerEmail, $role, $now): void {
            try {
                $fb->addDoc('vaultAudit', array_merge(['action' => $what, 'actorEmail' => $callerEmail, 'actorRole' => $role, 'at' => $now], $details));
            } catch (Throwable $e) {
                error_log('[portal-api] vault audit failed: ' . $e->getMessage());
            }
        };

        if ($action === 'vault_save') {
            if (!$canVault) {
                fail('Access denied.', 403);
            }
            $id = $str('id', 40);
            $title = $str('title', 120);
            $meta = [
                'title' => $title,
                'username' => $str('username', 200),
                'url' => $str('url', 300),
                'category' => $str('category', 60),
                'updatedAt' => $now,
                'updatedBy' => $callerEmail,
            ];
            if ($title === '') {
                fail('Give the entry a name.');
            }
            $password = (string) ($body['password'] ?? '');
            $notes = array_key_exists('notes', $body) ? mb_substr((string) $body['notes'], 0, 4000) : null;
            if (strlen($password) > 1000) {
                fail('That password is too long.');
            }
            if ($id === '') {
                $clientId = $str('clientId', 60);
                $client = $clientId !== '' ? $fb->getDoc('clients', $clientId) : null;
                if (!$client) {
                    fail('Choose the company.');
                }
                if ($password === '') {
                    fail('Enter the password.');
                }
                $id = $newId();
                $fb->createDoc('vaultSecrets', $id, Vault::encrypt(['password' => $password, 'notes' => (string) $notes], $id));
                $fb->createDoc('vaultEntries', $id, $meta + [
                    'clientId' => $clientId,
                    'hasNotes' => trim((string) $notes) !== '',
                    'createdAt' => $now,
                    'createdBy' => $callerEmail,
                    'passwordChangedAt' => $now,
                ]);
                $vaultAudit('created', ['entryId' => $id, 'entryTitle' => $title, 'clientId' => $clientId]);
                respond(['ok' => true, 'id' => $id]);
            }
            $entry = $fb->getDoc('vaultEntries', $id);
            if (!$entry) {
                fail('Entry not found.', 404);
            }
            if ($password !== '' || $notes !== null) {
                $old = $fb->getDoc('vaultSecrets', $id);
                $secret = $old ? Vault::decrypt($old, $id) : ['password' => '', 'notes' => ''];
                if ($password !== '') {
                    $secret['password'] = $password;
                    $meta['passwordChangedAt'] = $now;
                }
                if ($notes !== null) {
                    $secret['notes'] = $notes;
                    $meta['hasNotes'] = trim($notes) !== '';
                }
                $enc = Vault::encrypt($secret, $id);
                $old ? $fb->patchDoc('vaultSecrets', $id, $enc) : $fb->createDoc('vaultSecrets', $id, $enc);
            }
            $fb->patchDoc('vaultEntries', $id, $meta);
            $vaultAudit($password !== '' ? 'password_changed' : 'updated', ['entryId' => $id, 'entryTitle' => $title, 'clientId' => (string) ($entry['clientId'] ?? '')]);
            respond(['ok' => true, 'id' => $id]);
        }

        if ($action === 'vault_delete') {
            if (!$callerIsAdmin) {
                fail('Only an administrator can delete a password.', 403);
            }
            $id = $str('id', 40);
            $entry = $id !== '' ? $fb->getDoc('vaultEntries', $id) : null;
            if (!$entry) {
                fail('Entry not found.', 404);
            }
            $fb->deleteDoc('vaultSecrets', $id);
            $fb->deleteDoc('vaultEntries', $id);
            $vaultAudit('deleted', ['entryId' => $id, 'entryTitle' => (string) ($entry['title'] ?? ''), 'clientId' => (string) ($entry['clientId'] ?? '')]);
            respond(['ok' => true]);
        }

        // Approved, still-usable grants held by the caller.
        $myGrants = function () use ($fb, $callerUid, $now): array {
            return array_values(array_filter(
                $fb->whereEquals('vaultRequests', 'requesterUid', $callerUid, 200),
                fn ($r) => ($r['status'] ?? '') === 'approved' && tsSeconds($r['expiresAt'] ?? null) > $now->getTimestamp(),
            ));
        };

        if ($action === 'vault_request') {
            if ($callerIsAdmin) {
                fail('Administrators can already see every password.');
            }
            if (!RateLimit::hit('vault_request', $callerUid, 10, 3600)) {
                fail('Too many requests. Please try again later.', 429);
            }
            $reason = $str('reason', 500);
            if ($reason === '') {
                fail('Say why you need access.');
            }
            $entry = null;
            if ($isManager) {
                $entry = $fb->getDoc('vaultEntries', $str('entryId', 40));
                if (!$entry || ($entry['clientId'] ?? '') !== ($caller['clientId'] ?? '') || ($caller['clientId'] ?? '') === '') {
                    fail('Password not found.', 404);
                }
                $clientId = (string) $entry['clientId'];
            } else {
                $clientId = $str('clientId', 60);
                if ($clientId === '' || !$fb->getDoc('clients', $clientId)) {
                    fail('Choose the company.');
                }
            }
            foreach ($fb->whereEquals('vaultRequests', 'requesterUid', $callerUid, 200) as $r) {
                $same = $isManager ? ($r['entryId'] ?? '') === $entry['id'] : ($r['clientId'] ?? '') === $clientId;
                if (!$same) {
                    continue;
                }
                if (($r['status'] ?? '') === 'pending') {
                    fail('You already have a request waiting for approval.', 409);
                }
                if (($r['status'] ?? '') === 'approved' && tsSeconds($r['expiresAt'] ?? null) > $now->getTimestamp()) {
                    fail('Your request is already approved.', 409);
                }
            }
            $company = $clientName($clientId);
            $rid = $newId();
            $fb->createDoc('vaultRequests', $rid, [
                'requesterUid' => $callerUid,
                'requesterEmail' => $callerEmail,
                'requesterName' => $callerName,
                'requesterRole' => $isManager ? 'manager' : 'agent',
                'clientId' => $clientId,
                'clientName' => $company,
                'entryId' => $entry ? (string) $entry['id'] : null,
                'entryTitle' => $entry ? (string) ($entry['title'] ?? '') : null,
                'reason' => $reason,
                'status' => 'pending',
                'createdAt' => $now,
            ]);
            $vaultAudit('requested', ['requestId' => $rid, 'clientId' => $clientId, 'entryId' => $entry['id'] ?? null]);

            $what = $entry ? "the password \"{$entry['title']}\" ({$company})" : "all {$company} passwords for 24 hours";
            $sent = [];
            foreach (['admin', 'agent', 'standard'] as $r) {
                foreach ($fb->whereEquals('users', 'role', $r, 200) as $u) {
                    $to = strtolower((string) ($u['email'] ?? ''));
                    if ($to === '' || $to === $callerEmail || ($u['active'] ?? true) === false || isset($sent[$to])) {
                        continue;
                    }
                    $sent[$to] = true;
                    $safeSend($to, (string) ($u['name'] ?? $to), "Password access request: {$company}", Mail::render([
                        'heading' => 'Password access request',
                        'intro' => "{$callerName} is asking to see {$what}.",
                        'rows' => ['Requested by' => "{$callerName} ({$callerEmail})", 'Role' => $isManager ? 'Company manager' : 'IT technician', 'Company' => $company, 'Reason' => $reason],
                        'button' => ['label' => 'Review the request', 'url' => $assetsBase . '/vault/requests'],
                        'footer' => 'Only approve if you know why this person needs it. Every view is logged.',
                    ]));
                }
            }
            respond(['ok' => true, 'id' => $rid]);
        }

        if ($action === 'vault_decide') {
            if (!$canVault) {
                fail('Access denied.', 403);
            }
            $rid = $str('id', 40);
            $req = $rid !== '' ? $fb->getDoc('vaultRequests', $rid) : null;
            if (!$req) {
                fail('Request not found.', 404);
            }
            if (($req['requesterUid'] ?? '') === $callerUid) {
                fail('Someone else has to approve your own request.', 403);
            }
            if (($req['status'] ?? '') !== 'pending') {
                fail('This request has already been decided.', 409);
            }
            $approve = ($body['decision'] ?? '') === 'approve';
            $note = $str('note', 500);
            $expires = $now->modify('+24 hours');
            $fb->patchDoc('vaultRequests', $rid, [
                'status' => $approve ? 'approved' : 'rejected',
                'decidedAt' => $now,
                'decidedBy' => $callerEmail,
                'decidedByName' => $callerName,
                'decisionNote' => $note,
                'expiresAt' => $approve ? $expires : null,
            ]);
            $vaultAudit($approve ? 'approved' : 'rejected', ['requestId' => $rid, 'clientId' => (string) ($req['clientId'] ?? ''), 'entryId' => $req['entryId'] ?? null, 'requesterEmail' => (string) ($req['requesterEmail'] ?? '')]);
            $isMgrReq = ($req['requesterRole'] ?? '') === 'manager';
            $company = (string) ($req['clientName'] ?? '');
            $intro = $approve
                ? ($isMgrReq
                    ? "Your request to see \"{$req['entryTitle']}\" was approved by {$callerName}. You can view it once, within the next 24 hours; it hides again 10 minutes after you open it."
                    : "Your request to see the {$company} passwords was approved by {$callerName}. You have access for 24 hours.")
                : "Your password access request for {$company} was not approved by {$callerName}.";
            $rows = ['Company' => $company];
            if ($note !== '') {
                $rows['Note'] = $note;
            }
            $safeSend((string) $req['requesterEmail'], (string) ($req['requesterName'] ?? ''), $approve ? "Approved: password access for {$company}" : "Not approved: password access for {$company}", Mail::render([
                'heading' => $approve ? 'Access approved' : 'Access not approved',
                'intro' => $intro,
                'rows' => $rows,
                'button' => $approve ? ['label' => 'Open the password vault', 'url' => $assetsBase . '/clients/' . rawurlencode((string) $req['clientId']) . '/passwords'] : null,
            ]));
            respond(['ok' => true]);
        }

        // vault_reveal
        if (!RateLimit::hit('vault_reveal', $callerUid, 60, 3600)) {
            fail('Too many requests. Please try again later.', 429);
        }
        $id = $str('entryId', 40);
        $entry = $id !== '' ? $fb->getDoc('vaultEntries', $id) : null;
        if (!$entry) {
            fail('Password not found.', 404);
        }
        $clientId = (string) ($entry['clientId'] ?? '');
        $grant = null;
        $hideAt = null;
        if ($callerIsAdmin) {
            // Admins: always.
        } elseif ($canVault) {
            foreach ($myGrants() as $g) {
                if (($g['requesterRole'] ?? '') === 'agent' && ($g['clientId'] ?? '') === $clientId) {
                    $grant = $g;
                    break;
                }
            }
            if (!$grant) {
                fail('Ask for access to this company\'s passwords first.', 403);
            }
        } else {
            if ($clientId === '' || $clientId !== ($caller['clientId'] ?? '')) {
                fail('Password not found.', 404);
            }
            foreach ($myGrants() as $g) {
                if (($g['entryId'] ?? '') === $id && empty($g['usedAt'])) {
                    $grant = $g;
                    break;
                }
            }
            if (!$grant) {
                fail('Ask for approval to view this password.', 403);
            }
            // One view only: mark used before handing the secret over.
            $hideAt = $now->modify('+10 minutes');
            $fb->patchDoc('vaultRequests', (string) $grant['id'], ['status' => 'used', 'usedAt' => $now, 'hideAt' => $hideAt]);
        }
        $sec = $fb->getDoc('vaultSecrets', $id);
        if (!$sec) {
            fail('This entry has no password stored.', 404);
        }
        try {
            $secret = Vault::decrypt($sec, $id);
        } catch (Throwable $e) {
            error_log('[portal-api] vault decrypt: ' . $e->getMessage());
            fail('This password could not be decrypted.', 500);
        }
        $vaultAudit('viewed', ['entryId' => $id, 'entryTitle' => (string) ($entry['title'] ?? ''), 'clientId' => $clientId, 'requestId' => $grant['id'] ?? null]);
        respond([
            'ok' => true,
            'password' => $secret['password'],
            'notes' => $secret['notes'],
            'hideAt' => $hideAt ? $hideAt->format(DATE_ATOM) : null,
            'accessUntil' => $grant && !$hideAt ? (new DateTimeImmutable('@' . tsSeconds($grant['expiresAt'] ?? null)))->format(DATE_ATOM) : null,
        ]);
    }

    default:
        fail('Unknown action.', 404);
}
