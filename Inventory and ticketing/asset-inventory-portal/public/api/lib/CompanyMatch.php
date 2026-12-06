<?php

declare(strict_types=1);

namespace Syseze\PortalApi;

/**
 * Maps whatever a person types as their company ("ARP", "Arp Advisory Pvt
 * Ltd", "C-Mart solution", "CMAT") to one of our client companies.
 *
 * Each company contributes keys from its name, short code and "aliases"
 * (comma-separated, set by an admin). Legal suffixes are ignored. A match
 * must point at exactly one company, otherwise nothing is matched and an
 * admin assigns the company by hand.
 */
final class CompanyMatch
{
    private const LEGAL = ['private', 'pvt', 'pte', 'limited', 'ltd', 'sdn', 'bhd', 'berhad', 'inc', 'incorporated',
        'llc', 'llp', 'plc', 'co', 'company', 'corp', 'corporation', 'the', 'm', 'pl', 'pvtltd', 'sdnbhd'];

    private const FREE_MAIL = ['gmail.com', 'googlemail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'live.com',
        'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'passmail.net', 'gmx.com', 'zoho.com', 'yandex.com', 'mail.com'];

    /** @return string[] significant lowercase tokens */
    public static function tokens(string $s): array
    {
        $s = strtolower(str_replace('&', ' and ', $s));
        $parts = preg_split('/[^a-z0-9]+/', $s, -1, PREG_SPLIT_NO_EMPTY) ?: [];
        return array_values(array_filter($parts, fn ($t) => !in_array($t, self::LEGAL, true)));
    }

    /** @param array<int,array<string,mixed>> $clients active client docs (with id) */
    public static function match(string $typed, string $email, array $clients): ?array
    {
        $u = self::tokens($typed);
        $uc = implode('', $u);
        $uf = $u[0] ?? '';
        $domain = strtolower((string) substr(strrchr($email, '@') ?: '', 1));

        $hits = [];
        foreach ($clients as $c) {
            $keys = array_merge(
                [(string) ($c['name'] ?? ''), (string) ($c['code'] ?? '')],
                array_map('trim', explode(',', (string) ($c['aliases'] ?? ''))),
            );
            $ok = false;
            foreach ($keys as $k) {
                $kt = self::tokens($k);
                if (!$kt || $uc === '') {
                    continue;
                }
                $kc = implode('', $kt);
                $kf = $kt[0];
                if ($uc === $kc                                   // "arp advisory" == "ARPADVISORY"
                    || $uf === $kc                                // "ARP Advisory Pvt Ltd" → code "arp"
                    || (strlen($uf) >= 3 && $uf === $kf)          // "CMART solution" → "CMART SOLUTIONS"
                    || (strlen($uf) >= 4 && strlen($kf) >= 4 && $uf[0] === $kf[0] && levenshtein($uf, $kf) <= 1)   // "CMAT" ≈ "CMART"
                    || (strlen($uc) >= 6 && strlen($kc) >= 6 && $uc[0] === $kc[0] && levenshtein($uc, $kc) <= 2)) {
                    $ok = true;
                    break;
                }
            }
            // Same company email domain (not a free mail provider).
            if (!$ok && $domain !== '' && !in_array($domain, self::FREE_MAIL, true)) {
                foreach (['contactEmail', 'approverEmail'] as $f) {
                    $d = strtolower((string) substr(strrchr((string) ($c[$f] ?? ''), '@') ?: '', 1));
                    if ($d !== '' && $d === $domain) {
                        $ok = true;
                        break;
                    }
                }
            }
            if ($ok) {
                $hits[$c['id']] = $c;
            }
        }
        return count($hits) === 1 ? array_values($hits)[0] : null;
    }
}
