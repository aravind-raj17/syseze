<?php

declare(strict_types=1);

namespace Syseze\PortalApi;

/**
 * Locates the private config (.env + service-account.json) and the composer
 * vendor folder. Secrets are never stored in this web-served folder; they are
 * read from (first match wins):
 *   1. $SYSEZE_PORTAL_CONFIG_DIR (environment variable)
 *   2. <home>/portal-private/               (outside public_html — preferred)
 *   3. <public_html>/monthly-report-automation/   (shared with the monthly
 *      report cron, protected by its own deny-all .htaccess)
 */
final class Config
{
    private static ?array $env = null;
    private static ?string $dir = null;

    public static function dir(): ?string
    {
        if (self::$dir !== null) {
            return self::$dir ?: null;
        }
        $publicHtml = dirname(__DIR__, 3); // .../public_html/assets/api/lib -> .../public_html
        $candidates = array_filter([
            getenv('SYSEZE_PORTAL_CONFIG_DIR') ?: null,
            dirname($publicHtml) . '/portal-private',
            $publicHtml . '/monthly-report-automation',
        ]);
        foreach ($candidates as $c) {
            if (is_file($c . '/.env')) {
                return self::$dir = $c;
            }
        }
        self::$dir = '';
        return null;
    }

    public static function vendorAutoload(): ?string
    {
        $publicHtml = dirname(__DIR__, 3);
        foreach ([self::dir(), $publicHtml . '/monthly-report-automation'] as $d) {
            if ($d && is_file($d . '/vendor/autoload.php')) {
                return $d . '/vendor/autoload.php';
            }
        }
        return null;
    }

    public static function env(string $key, ?string $default = null): ?string
    {
        if (self::$env === null) {
            self::$env = [];
            $dir = self::dir();
            if ($dir) {
                // Minimal .env parser (KEY=VALUE, optional quotes, # comments)
                // so the API has no hard dependency on phpdotenv.
                foreach (file($dir . '/.env', FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $line) {
                    $line = trim($line);
                    if ($line === '' || $line[0] === '#' || !str_contains($line, '=')) {
                        continue;
                    }
                    [$k, $v] = array_map('trim', explode('=', $line, 2));
                    if (strlen($v) >= 2 && ($v[0] === '"' || $v[0] === "'") && $v[strlen($v) - 1] === $v[0]) {
                        $v = substr($v, 1, -1);
                    }
                    self::$env[$k] = $v;
                }
            }
        }
        $val = self::$env[$key] ?? getenv($key);
        return ($val === false || $val === null || $val === '') ? $default : (string) $val;
    }

    public static function serviceAccountPath(): ?string
    {
        $p = self::env('SERVICE_ACCOUNT_PATH', 'service-account.json');
        $dir = self::dir();
        if (!str_starts_with($p, '/')) {
            if (!$dir) {
                return null;
            }
            $p = $dir . '/' . $p;
        }
        return is_file($p) ? $p : null;
    }

    /** Microsoft 365 via Graph (Entra ID app registration, client credentials). */
    public static function graphConfigured(): bool
    {
        foreach (['GRAPH_TENANT_ID', 'GRAPH_CLIENT_ID', 'GRAPH_CLIENT_SECRET', 'MAIL_FROM'] as $k) {
            if (!self::env($k)) {
                return false;
            }
        }
        return true;
    }

    public static function mailConfigured(): bool
    {
        return self::graphConfigured() || self::smtpConfigured();
    }

    public static function smtpConfigured(): bool
    {
        foreach (['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM_EMAIL'] as $k) {
            if (!self::env($k)) {
                return false;
            }
        }
        return true;
    }

    public static function portalUrl(): string
    {
        return rtrim(self::env('PORTAL_URL', 'https://tickets.syseze.com'), '/');
    }
}
