<?php

declare(strict_types=1);

namespace Syseze\PortalApi;

use PHPMailer\PHPMailer\PHPMailer;
use RuntimeException;

/**
 * Branded transactional email. Sends through Microsoft 365 (Graph API) when
 * GRAPH_* settings are present, otherwise over SMTP.
 */
final class Mail
{
    public static function e(?string $s): string
    {
        return htmlspecialchars((string) $s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }

    /**
     * @param array{heading:string, intro?:string, rows?:array<string,string>, quote?:string, button?:array{label:string,url:string}, secondary?:array{label:string,url:string}, footer?:string} $c
     *        Every value is plain text and is escaped here.
     */
    public static function render(array $c): string
    {
        $e = [self::class, 'e'];
        $rows = '';
        foreach ($c['rows'] ?? [] as $k => $v) {
            $rows .= '<tr><td style="padding:6px 0;color:#64748b;font-size:13px;width:38%;vertical-align:top">' . $e($k) . '</td>'
                . '<td style="padding:6px 0;color:#0f172a;font-size:14px;font-weight:600">' . nl2br($e($v)) . '</td></tr>';
        }
        $quote = !empty($c['quote'])
            ? '<div style="margin:18px 0;padding:14px 16px;background:#f1f5f9;border-left:4px solid #6366f1;border-radius:8px;color:#334155;font-size:14px;line-height:1.55">' . nl2br($e($c['quote'])) . '</div>'
            : '';
        $btn = '';
        if (!empty($c['button'])) {
            $btn .= '<a href="' . $e($c['button']['url']) . '" style="display:inline-block;background:' . ($c['buttonColor'] ?? '#4f46e5') . ';color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:10px;margin:6px 8px 6px 0">' . $e($c['button']['label']) . '</a>';
        }
        if (!empty($c['secondary'])) {
            $btn .= '<a href="' . $e($c['secondary']['url']) . '" style="display:inline-block;background:#ffffff;color:#b91c1c;border:1px solid #fecaca;text-decoration:none;font-weight:600;font-size:14px;padding:11px 22px;border-radius:10px;margin:6px 0">' . $e($c['secondary']['label']) . '</a>';
        }
        $footer = $e($c['footer'] ?? 'You are receiving this because you use the SysEze IT Service Portal.');
        $portal = $e(Config::portalUrl());

        return '<!doctype html><html><body style="margin:0;background:#f4f5fb;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">'
            . '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f5fb;padding:28px 12px"><tr><td align="center">'
            . '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 8px 30px rgba(15,23,42,.08)">'
            . '<tr><td style="background:#151b45;background-image:linear-gradient(135deg,#111745,#2a1b66 60%,#7a1d55);padding:22px 28px">'
            . '<div style="color:#ffffff;font-size:17px;font-weight:700;letter-spacing:.2px">SysEze <span style="color:#c7d2fe;font-weight:500">IT Service Portal</span></div></td></tr>'
            . '<tr><td style="padding:28px">'
            . '<h1 style="margin:0 0 10px;font-size:20px;color:#0f172a">' . $e($c['heading']) . '</h1>'
            . (!empty($c['intro']) ? '<p style="margin:0 0 16px;color:#334155;font-size:15px;line-height:1.6">' . nl2br($e($c['intro'])) . '</p>' : '')
            . ($rows ? '<table role="presentation" width="100%" style="border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;margin:8px 0 4px">' . $rows . '</table>' : '')
            . $quote
            . ($btn ? '<div style="margin-top:20px">' . $btn . '</div>' : '')
            . '</td></tr>'
            . '<tr><td style="padding:16px 28px;background:#f8fafc;color:#94a3b8;font-size:12px;line-height:1.5">' . $footer . '<br><a href="' . $portal . '" style="color:#6366f1">' . $portal . '</a></td></tr>'
            . '</table></td></tr></table></body></html>';
    }

    public static function send(string $to, string $toName, string $subject, string $html, ?string $replyTo = null): void
    {
        if (!Config::mailConfigured()) {
            throw new RuntimeException('Email is not configured on the server.');
        }
        if (!filter_var($to, FILTER_VALIDATE_EMAIL)) {
            throw new RuntimeException('Invalid recipient.');
        }
        if (Config::graphConfigured()) {
            self::sendGraph($to, $toName, $subject, $html, $replyTo);
            return;
        }
        $mail = new PHPMailer(true);
        $mail->CharSet = 'UTF-8';
        $mail->isSMTP();
        $mail->Host = Config::env('SMTP_HOST');
        $mail->Port = (int) Config::env('SMTP_PORT', '465');
        $mail->SMTPAuth = true;
        $mail->Username = Config::env('SMTP_USER');
        $mail->Password = Config::env('SMTP_PASS');
        $mail->SMTPSecure = Config::env('SMTP_ENCRYPTION', 'ssl');
        $mail->Timeout = 20;
        $mail->setFrom(Config::env('SMTP_FROM_EMAIL'), Config::env('NOTIFY_FROM_NAME', Config::env('SMTP_FROM_NAME', 'SysEze IT Support')));
        $mail->addAddress($to, preg_replace('/[\r\n]+/', ' ', $toName));
        if ($replyTo && filter_var($replyTo, FILTER_VALIDATE_EMAIL)) {
            $mail->addReplyTo($replyTo);
        }
        $mail->isHTML(true);
        $mail->Subject = preg_replace('/[\r\n]+/', ' ', $subject);
        $mail->Body = $html;
        $mail->AltBody = trim(html_entity_decode(strip_tags(str_replace(['<br>', '</p>', '</tr>', '</h1>'], ["\n", "\n\n", "\n", "\n\n"], $html)), ENT_QUOTES, 'UTF-8'));
        try {
            $mail->send();
        } catch (\Throwable $e) {
            error_log('[portal-api] mail to ' . $to . ' failed: ' . $mail->ErrorInfo);
            throw new RuntimeException('The email could not be sent.');
        }
    }

    private static ?array $graphToken = null;

    private static function graphToken(): string
    {
        if (self::$graphToken && self::$graphToken['exp'] > time() + 60) {
            return self::$graphToken['token'];
        }
        $res = self::http('POST', 'https://login.microsoftonline.com/' . rawurlencode((string) Config::env('GRAPH_TENANT_ID')) . '/oauth2/v2.0/token', [
            'Content-Type: application/x-www-form-urlencoded',
        ], http_build_query([
            'client_id' => Config::env('GRAPH_CLIENT_ID'),
            'client_secret' => Config::env('GRAPH_CLIENT_SECRET'),
            'scope' => 'https://graph.microsoft.com/.default',
            'grant_type' => 'client_credentials',
        ]));
        $json = json_decode($res['body'], true);
        if ($res['status'] !== 200 || empty($json['access_token'])) {
            error_log('[portal-api] graph token failed: HTTP ' . $res['status'] . ' ' . substr($res['body'], 0, 300));
            throw new RuntimeException('The email could not be sent.');
        }
        self::$graphToken = ['token' => $json['access_token'], 'exp' => time() + (int) ($json['expires_in'] ?? 3000)];
        return self::$graphToken['token'];
    }

    private static function sendGraph(string $to, string $toName, string $subject, string $html, ?string $replyTo): void
    {
        $message = [
            'subject' => preg_replace('/[\r\n]+/', ' ', $subject),
            'body' => ['contentType' => 'HTML', 'content' => $html],
            'toRecipients' => [['emailAddress' => ['address' => $to, 'name' => preg_replace('/[\r\n]+/', ' ', $toName)]]],
        ];
        if ($replyTo && filter_var($replyTo, FILTER_VALIDATE_EMAIL)) {
            $message['replyTo'] = [['emailAddress' => ['address' => $replyTo]]];
        }
        $from = (string) Config::env('MAIL_FROM');
        $res = self::http('POST', 'https://graph.microsoft.com/v1.0/users/' . rawurlencode($from) . '/sendMail', [
            'Authorization: Bearer ' . self::graphToken(),
            'Content-Type: application/json',
        ], json_encode(['message' => $message, 'saveToSentItems' => true], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
        if ($res['status'] !== 202) {
            error_log('[portal-api] graph sendMail to ' . $to . ' failed: HTTP ' . $res['status'] . ' ' . substr($res['body'], 0, 300));
            throw new RuntimeException('The email could not be sent.');
        }
    }

    /**
     * A Microsoft Graph call with the app's token (used to read the support
     * mailbox). Returns the HTTP status and decoded JSON (or null).
     *
     * @return array{status:int, json:mixed}
     */
    public static function graph(string $method, string $url, ?array $body = null, array $extraHeaders = []): array
    {
        $res = self::http($method, $url, array_merge([
            'Authorization: Bearer ' . self::graphToken(),
            'Content-Type: application/json',
        ], $extraHeaders), $body === null ? '' : (string) json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
        return ['status' => $res['status'], 'json' => json_decode($res['body'], true)];
    }

    /** @return array{status:int, body:string} */
    private static function http(string $method, string $url, array $headers, string $body): array
    {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_POSTFIELDS => $body,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 20,
            CURLOPT_CONNECTTIMEOUT => 10,
        ]);
        $out = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $err = curl_error($ch);
        curl_close($ch);
        if ($out === false) {
            error_log('[portal-api] http ' . $url . ' failed: ' . $err);
            return ['status' => 0, 'body' => ''];
        }
        return ['status' => $status, 'body' => (string) $out];
    }
}
