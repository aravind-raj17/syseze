<?php

declare(strict_types=1);

namespace Syseze\PortalApi;

/**
 * Rules for turning emails in the IT support mailbox into tickets and
 * replies. Pure functions only (no network), so they are easy to test; the
 * mailbox reading itself happens in index.php (action mail_poll).
 */
final class Inbox
{
    /** Never treated as a company domain, even if someone types one in. */
    public const FREE_MAIL = ['gmail.com', 'googlemail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'live.com',
        'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'passmail.net', 'gmx.com', 'zoho.com', 'yandex.com', 'mail.com', 'msn.com'];

    public static function domainOf(string $email): string
    {
        $at = strrchr(strtolower(trim($email)), '@');
        return $at === false ? '' : substr($at, 1);
    }

    /** "Acme.com, @acme.com.my ;bad" -> ['acme.com', 'acme.com.my'] */
    public static function domains(string $s): array
    {
        $out = [];
        foreach (preg_split('/[\s,;]+/', strtolower($s), -1, PREG_SPLIT_NO_EMPTY) ?: [] as $d) {
            $d = ltrim($d, '@');
            if (preg_match('/^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/', $d) && !in_array($d, self::FREE_MAIL, true)) {
                $out[$d] = true;
            }
        }
        return array_keys($out);
    }

    /**
     * The one active company that lists this email domain, or null when none
     * or more than one does (then nobody guesses; the email is left alone).
     *
     * @param array<int,array<string,mixed>> $clients
     */
    public static function companyForDomain(string $domain, array $clients): ?array
    {
        if ($domain === '' || in_array($domain, self::FREE_MAIL, true)) {
            return null;
        }
        $hits = array_values(array_filter($clients, fn ($c) => ($c['active'] ?? true) !== false
            && in_array($domain, self::domains((string) ($c['emailDomains'] ?? '')), true)));
        return count($hits) === 1 ? $hits[0] : null;
    }

    /** The ticket number in a subject, e.g. "RE: [ARP-012] Printer" -> "ARP-012". */
    public static function refFromSubject(string $subject): ?string
    {
        return preg_match('/\[([A-Z0-9]{1,10}-\d{3,})\]/i', $subject, $m) ? strtoupper($m[1]) : null;
    }

    /** "RE: FW: Printer jammed" -> "Printer jammed" */
    public static function cleanSubject(string $subject): string
    {
        // Drop our own ticket tags ("[ARP-012]") so a follow-up gets a clean title.
        $s = trim(preg_replace('/\s+/', ' ', preg_replace('/\[[A-Z0-9]{1,10}-\d{3,}\]/i', ' ', $subject)));
        do {
            $before = $s;
            $s = trim(preg_replace('/^(re|fw|fwd|aw|wg|sv|vs|tr)\s*:\s*/i', '', $s));
        } while ($s !== $before);
        return mb_substr($s, 0, 200);
    }

    /** Out-of-office replies, bounces and bulk mail: never tickets. */
    public static function isAutomated(string $from, string $subject, array $headers): bool
    {
        $local = strtolower((string) strstr($from, '@', true));
        if (preg_match('/^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounces?|notifications?)\b/', $local)) {
            return true;
        }
        if (preg_match('/^(automatic reply|auto(matic)?[- ]?reply|out of (the )?office|undeliverable|delivery status notification|mail delivery failed|returned mail)\b/i', trim($subject))) {
            return true;
        }
        foreach ($headers as $h) {
            $name = strtolower((string) ($h['name'] ?? ''));
            $value = strtolower(trim((string) ($h['value'] ?? '')));
            if ($name === 'auto-submitted' && $value !== '' && $value !== 'no') {
                return true;
            }
            if ($name === 'precedence' && in_array($value, ['bulk', 'junk', 'list', 'auto_reply'], true)) {
                return true;
            }
            if ($name === 'list-unsubscribe' || $name === 'x-autoreply' || $name === 'x-autorespond') {
                return true;
            }
        }
        return false;
    }

    /**
     * How far we can trust the From address, from the headers Microsoft 365
     * adds on delivery:
     *   'internal' - sent by a signed-in user of our own tenant
     *   'pass'     - external, and DMARC / composite authentication passed
     *   'fail'     - DMARC or composite authentication failed (likely forged)
     *   'unknown'  - no verdict in the headers
     */
    public static function senderAuth(array $headers): string
    {
        $authAs = '';
        $results = '';
        foreach ($headers as $h) {
            $name = strtolower((string) ($h['name'] ?? ''));
            if ($name === 'x-ms-exchange-organization-authas') {
                $authAs = strtolower(trim((string) ($h['value'] ?? '')));
            } elseif ($name === 'authentication-results' || $name === 'arc-authentication-results') {
                $results .= ' ' . strtolower((string) ($h['value'] ?? ''));
            }
        }
        if ($authAs === 'internal') {
            return 'internal';
        }
        if (preg_match('/\b(dmarc|compauth)=fail\b/', $results)) {
            return 'fail';
        }
        if (preg_match('/\b(dmarc=pass|compauth=pass)\b/', $results)) {
            return 'pass';
        }
        return 'unknown';
    }

    /**
     * The new part of a reply: everything above the quoted earlier message.
     * Graph's uniqueBody usually does this already; this catches the rest
     * (Gmail "On … wrote:", Outlook "From: … Sent:", "> quoted" lines).
     */
    public static function cleanReply(string $text): string
    {
        $text = str_replace(["\r\n", "\r"], "\n", $text);
        $lines = explode("\n", $text);
        $out = [];
        foreach ($lines as $i => $line) {
            $t = trim($line);
            if (preg_match('/^-{2,}\s*(original message|forwarded message)\s*-{2,}$/i', $t)
                || preg_match('/^_{10,}$/', $t)
                || preg_match('/^on .{4,200}wrote:$/i', $t)
                || (preg_match('/^from:\s/i', $t) && preg_match('/^(sent|date):\s/i', trim($lines[$i + 1] ?? '')))) {
                break;
            }
            if (str_starts_with($t, '>')) {
                continue;
            }
            $out[] = rtrim($line);
        }
        $s = trim(preg_replace("/\n{3,}/", "\n\n", implode("\n", $out)));
        return mb_substr($s, 0, 10000);
    }

    /** Plain text of a whole new email (keeps everything, tidied). */
    public static function cleanBody(string $text): string
    {
        $s = str_replace(["\r\n", "\r", "\u{00A0}"], ["\n", "\n", ' '], $text);
        $s = trim(preg_replace("/\n{3,}/", "\n\n", preg_replace('/[ \t]+\n/', "\n", $s)));
        return mb_substr($s, 0, 10000);
    }

    /** A Firestore-style random document id. */
    public static function newId(): string
    {
        $chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        $id = '';
        for ($i = 0; $i < 20; $i++) {
            $id .= $chars[random_int(0, 61)];
        }
        return $id;
    }
}
