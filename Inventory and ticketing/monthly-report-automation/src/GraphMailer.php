<?php

declare(strict_types=1);

namespace Syseze\MonthlyReport;

/**
 * Sends the report through Microsoft 365 (Graph API, Entra ID app with the
 * Mail.Send application permission). Same interface as Mailer (SMTP).
 */
class GraphMailer
{
    private ?string $token = null;

    public function __construct(
        private string $tenantId,
        private string $clientId,
        private string $clientSecret,
        private string $fromEmail,
    ) {
    }

    public function sendReport(string $toEmail, string $toName, string $subject, string $bodyHtml, string $attachmentPath, string $attachmentName): void
    {
        $message = [
            'subject' => $subject,
            'body' => ['contentType' => 'HTML', 'content' => $bodyHtml],
            'toRecipients' => [['emailAddress' => ['address' => $toEmail, 'name' => $toName]]],
        ];
        if ($attachmentPath !== '' && is_file($attachmentPath)) {
            $message['attachments'] = [[
                '@odata.type' => '#microsoft.graph.fileAttachment',
                'name' => $attachmentName,
                'contentType' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'contentBytes' => base64_encode((string) file_get_contents($attachmentPath)),
            ]];
        }
        [$status, $body] = $this->http(
            'https://graph.microsoft.com/v1.0/users/' . rawurlencode($this->fromEmail) . '/sendMail',
            ['Authorization: Bearer ' . $this->token(), 'Content-Type: application/json'],
            (string) json_encode(['message' => $message, 'saveToSentItems' => true], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
        );
        if ($status !== 202) {
            throw new \RuntimeException("Failed to email {$toEmail} via Microsoft 365: HTTP {$status} " . substr($body, 0, 300));
        }
    }

    private function token(): string
    {
        if ($this->token) {
            return $this->token;
        }
        [$status, $body] = $this->http(
            'https://login.microsoftonline.com/' . rawurlencode($this->tenantId) . '/oauth2/v2.0/token',
            ['Content-Type: application/x-www-form-urlencoded'],
            http_build_query([
                'client_id' => $this->clientId,
                'client_secret' => $this->clientSecret,
                'scope' => 'https://graph.microsoft.com/.default',
                'grant_type' => 'client_credentials',
            ]),
        );
        $json = json_decode($body, true);
        if ($status !== 200 || empty($json['access_token'])) {
            throw new \RuntimeException('Microsoft 365 sign-in failed: HTTP ' . $status . ' ' . substr($body, 0, 300));
        }
        return $this->token = $json['access_token'];
    }

    /** @return array{0:int,1:string} */
    private function http(string $url, array $headers, string $payload): array
    {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 30,
        ]);
        $out = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $err = curl_error($ch);
        curl_close($ch);
        if ($out === false) {
            throw new \RuntimeException('Network error: ' . $err);
        }
        return [$status, (string) $out];
    }
}
