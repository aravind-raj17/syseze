<?php

declare(strict_types=1);

namespace Syseze\PortalApi;

use Firebase\JWT\JWT;
use Firebase\JWT\Key;
use RuntimeException;

/**
 * Firebase server-side access over REST, authenticated with a service
 * account: ID-token verification, Firestore reads/writes and the Identity
 * Toolkit admin endpoints (set password, disable account).
 */
final class Firebase
{
    private string $projectId;
    private string $clientEmail;
    private string $privateKey;
    private ?string $token = null;
    private int $tokenExp = 0;

    public function __construct(string $serviceAccountPath)
    {
        $json = json_decode((string) file_get_contents($serviceAccountPath), true);
        if (!is_array($json) || empty($json['project_id']) || empty($json['client_email']) || empty($json['private_key'])) {
            throw new RuntimeException('Service account key is invalid.');
        }
        $this->projectId = $json['project_id'];
        $this->clientEmail = $json['client_email'];
        $this->privateKey = $json['private_key'];
    }

    public function projectId(): string
    {
        return $this->projectId;
    }

    // ---------------------------------------------------------------- auth

    /** Verifies a Firebase ID token and returns its claims (uid in 'sub'). */
    public function verifyIdToken(string $idToken): array
    {
        $certs = $this->googleCerts();
        $keys = [];
        foreach ($certs as $kid => $pem) {
            $keys[$kid] = new Key($pem, 'RS256');
        }
        JWT::$leeway = 60;
        $claims = (array) JWT::decode($idToken, $keys);
        if (($claims['aud'] ?? '') !== $this->projectId
            || ($claims['iss'] ?? '') !== 'https://securetoken.google.com/' . $this->projectId
            || empty($claims['sub'])
            || (int) ($claims['auth_time'] ?? PHP_INT_MAX) > time() + 60) {
            throw new RuntimeException('Invalid token claims.');
        }
        return $claims;
    }

    private function googleCerts(): array
    {
        $cache = sys_get_temp_dir() . '/syseze-portal-google-certs.json';
        if (is_file($cache)) {
            $data = json_decode((string) file_get_contents($cache), true);
            if (is_array($data) && ($data['exp'] ?? 0) > time() && !empty($data['certs'])) {
                return $data['certs'];
            }
        }
        $ch = curl_init('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_HEADER => true]);
        $raw = curl_exec($ch);
        $headerSize = curl_getinfo($ch, CURLINFO_HEADER_SIZE);
        curl_close($ch);
        if ($raw === false) {
            throw new RuntimeException('Could not fetch Google signing keys.');
        }
        $headers = substr((string) $raw, 0, $headerSize);
        $certs = json_decode(substr((string) $raw, $headerSize), true);
        if (!is_array($certs) || !$certs) {
            throw new RuntimeException('Invalid Google signing keys.');
        }
        $maxAge = preg_match('/max-age=(\d+)/i', $headers, $m) ? (int) $m[1] : 3600;
        @file_put_contents($cache, json_encode(['exp' => time() + min($maxAge, 21600), 'certs' => $certs]), LOCK_EX);
        return $certs;
    }

    private function accessToken(): string
    {
        if ($this->token !== null && time() < $this->tokenExp - 60) {
            return $this->token;
        }
        $now = time();
        $assertion = JWT::encode([
            'iss' => $this->clientEmail,
            'scope' => 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/cloud-platform',
            'aud' => 'https://oauth2.googleapis.com/token',
            'iat' => $now,
            'exp' => $now + 3600,
        ], $this->privateKey, 'RS256');
        $res = $this->http('POST', 'https://oauth2.googleapis.com/token', http_build_query([
            'grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer',
            'assertion' => $assertion,
        ]), 'application/x-www-form-urlencoded', false);
        if (empty($res['access_token'])) {
            throw new RuntimeException('Could not obtain a Google access token.');
        }
        $this->token = $res['access_token'];
        $this->tokenExp = $now + (int) ($res['expires_in'] ?? 3600);
        return $this->token;
    }

    // ----------------------------------------------------------- firestore

    private function docsBase(): string
    {
        return "https://firestore.googleapis.com/v1/projects/{$this->projectId}/databases/(default)/documents";
    }

    /** Returns the decoded document (with 'id') or null if it doesn't exist. */
    public function getDoc(string $collection, string $id): ?array
    {
        if (!preg_match('/^[A-Za-z0-9_-]{1,128}$/', $id)) {
            return null;
        }
        try {
            $doc = $this->http('GET', $this->docsBase() . "/{$collection}/{$id}");
        } catch (HttpNotFound) {
            return null;
        }
        return array_merge(['id' => $id], self::decodeFields($doc['fields'] ?? []));
    }

    /** Updates only the given fields (update mask), leaving the rest intact. */
    public function patchDoc(string $collection, string $id, array $fields): void
    {
        $mask = implode('&', array_map(fn ($k) => 'updateMask.fieldPaths=' . rawurlencode($k), array_keys($fields)));
        $this->http('PATCH', $this->docsBase() . "/{$collection}/{$id}?{$mask}&currentDocument.exists=true", json_encode(['fields' => self::encodeFields($fields)]));
    }

    public function addDoc(string $collection, array $fields): void
    {
        $this->http('POST', $this->docsBase() . "/{$collection}", json_encode(['fields' => self::encodeFields($fields)]));
    }

    /** Creates a document with a chosen id (fails if it already exists). */
    public function createDoc(string $collection, string $id, array $fields): void
    {
        $this->http('POST', $this->docsBase() . "/{$collection}?documentId=" . rawurlencode($id), json_encode(['fields' => self::encodeFields($fields)]));
    }

    public function deleteDoc(string $collection, string $id): void
    {
        if (!preg_match('/^[A-Za-z0-9_-]{1,128}$/', $id)) {
            return;
        }
        try {
            $this->http('DELETE', $this->docsBase() . "/{$collection}/{$id}");
        } catch (HttpNotFound) {
            // already gone
        }
    }

    /**
     * Atomically adds 1 to $collection/$id.$field (creating the document if
     * needed) and returns the new value. Safe under concurrent calls.
     */
    public function incrementCounter(string $collection, string $id, string $field): int
    {
        $name = "projects/{$this->projectId}/databases/(default)/documents/{$collection}/{$id}";
        $res = $this->http('POST', $this->docsBase() . ':commit', json_encode([
            'writes' => [[
                'update' => ['name' => $name, 'fields' => new \stdClass()],
                'updateMask' => ['fieldPaths' => []],
                'updateTransforms' => [['fieldPath' => $field, 'increment' => ['integerValue' => '1']]],
            ]],
        ]));
        $v = $res['writeResults'][0]['transformResults'][0]['integerValue'] ?? null;
        if ($v === null) {
            throw new \RuntimeException('Counter increment returned no value.');
        }
        return (int) $v;
    }

    /** All documents in a (small) collection. */
    public function listDocs(string $collection): array
    {
        $out = [];
        $token = '';
        do {
            $res = $this->http('GET', $this->docsBase() . "/{$collection}?pageSize=300" . ($token ? '&pageToken=' . rawurlencode($token) : ''));
            foreach ($res['documents'] ?? [] as $d) {
                $out[] = array_merge(['id' => basename($d['name'])], self::decodeFields($d['fields'] ?? []));
            }
            $token = (string) ($res['nextPageToken'] ?? '');
        } while ($token !== '');
        return $out;
    }

    /** Documents in $collection where string $field == $value (up to $limit). */
    public function whereEquals(string $collection, string $field, string $value, int $limit = 500): array
    {
        $res = $this->http('POST', $this->docsBase() . ':runQuery', json_encode([
            'structuredQuery' => [
                'from' => [['collectionId' => $collection]],
                'where' => ['fieldFilter' => ['field' => ['fieldPath' => $field], 'op' => 'EQUAL', 'value' => ['stringValue' => $value]]],
                'limit' => $limit,
            ],
        ]));
        $out = [];
        foreach ($res as $row) {
            if (!empty($row['document'])) {
                $out[] = array_merge(['id' => basename($row['document']['name'])], self::decodeFields($row['document']['fields'] ?? []));
            }
        }
        return $out;
    }

    /** First document in $collection where $field == $value, or null. */
    /** Documents whose timestamp $field is before $before (oldest first). */
    public function olderThan(string $collection, string $field, \DateTimeInterface $before, int $limit = 300): array
    {
        $res = $this->http('POST', $this->docsBase() . ':runQuery', json_encode([
            'structuredQuery' => [
                'from' => [['collectionId' => $collection]],
                'where' => ['fieldFilter' => ['field' => ['fieldPath' => $field], 'op' => 'LESS_THAN', 'value' => ['timestampValue' => (new \DateTimeImmutable('@' . $before->getTimestamp()))->format('Y-m-d\TH:i:s\Z')]]],
                'orderBy' => [['field' => ['fieldPath' => $field], 'direction' => 'ASCENDING']],
                'limit' => $limit,
            ],
        ]));
        $out = [];
        foreach ($res as $row) {
            if (!empty($row['document'])) {
                $out[] = basename($row['document']['name']);
            }
        }
        return $out;
    }

    public function findOne(string $collection, string $field, string $value): ?array
    {
        $res = $this->http('POST', $this->docsBase() . ':runQuery', json_encode([
            'structuredQuery' => [
                'from' => [['collectionId' => $collection]],
                'where' => ['fieldFilter' => ['field' => ['fieldPath' => $field], 'op' => 'EQUAL', 'value' => ['stringValue' => $value]]],
                'limit' => 1,
            ],
        ]));
        foreach ($res as $row) {
            if (!empty($row['document'])) {
                return array_merge(['id' => basename($row['document']['name'])], self::decodeFields($row['document']['fields'] ?? []));
            }
        }
        return null;
    }

    // ------------------------------------------------------ identity admin

    /** Creates an email/password login; returns its uid. Throws 'EMAIL_EXISTS' if taken. */
    public function createAuthUser(string $email, string $password, string $displayName): string
    {
        $res = $this->http('POST', "https://identitytoolkit.googleapis.com/v1/projects/{$this->projectId}/accounts", json_encode([
            'email' => $email, 'password' => $password, 'displayName' => $displayName, 'emailVerified' => false,
        ]));
        if (empty($res['localId'])) {
            throw new RuntimeException('Account was not created.');
        }
        return (string) $res['localId'];
    }

    /**
     * Creates a password-reset code for $email without Firebase sending its
     * own email. Returns the oobCode, or null if no such account exists.
     */
    public function passwordResetCode(string $email): ?string
    {
        try {
            $res = $this->http('POST', "https://identitytoolkit.googleapis.com/v1/projects/{$this->projectId}/accounts:sendOobCode", json_encode([
                'requestType' => 'PASSWORD_RESET', 'email' => $email, 'returnOobLink' => true,
            ]));
        } catch (RuntimeException $e) {
            if (str_contains($e->getMessage(), 'EMAIL_NOT_FOUND') || str_contains($e->getMessage(), 'USER_NOT_FOUND')) {
                return null;
            }
            throw $e;
        }
        parse_str((string) parse_url((string) ($res['oobLink'] ?? ''), PHP_URL_QUERY), $q);
        return isset($q['oobCode']) && is_string($q['oobCode']) ? $q['oobCode'] : null;
    }

    public function deleteAuthUser(string $uid): void
    {
        $this->http('POST', "https://identitytoolkit.googleapis.com/v1/projects/{$this->projectId}/accounts:delete", json_encode(['localId' => $uid]));
    }

    public function updateAuthUser(string $uid, array $changes): void
    {
        $this->http('POST', "https://identitytoolkit.googleapis.com/v1/projects/{$this->projectId}/accounts:update", json_encode(array_merge(['localId' => $uid], $changes)));
    }

    // ---------------------------------------------------------------- http

    private function http(string $method, string $url, ?string $body = null, string $contentType = 'application/json', bool $auth = true): array
    {
        $ch = curl_init($url);
        $headers = ['Content-Type: ' . $contentType];
        if ($auth) {
            $headers[] = 'Authorization: Bearer ' . $this->accessToken();
        }
        curl_setopt_array($ch, [
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 20,
            CURLOPT_HTTPHEADER => $headers,
        ]);
        if ($body !== null) {
            curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
        }
        $raw = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $err = curl_error($ch);
        curl_close($ch);
        if ($raw === false) {
            throw new RuntimeException("HTTP {$method} failed: {$err}");
        }
        if ($status === 404) {
            throw new HttpNotFound();
        }
        if ($status >= 400) {
            error_log("[portal-api] {$method} {$url} -> {$status}: " . substr((string) $raw, 0, 500));
            $detail = (string) (json_decode((string) $raw, true)['error']['message'] ?? '');
            throw new RuntimeException("Upstream request failed ({$status})" . ($detail !== '' ? ": {$detail}" : '.'));
        }
        return json_decode((string) $raw, true) ?? [];
    }

    // ------------------------------------------------------------- codecs

    public static function decodeFields(array $fields): array
    {
        $out = [];
        foreach ($fields as $k => $v) {
            $out[$k] = self::decodeValue($v);
        }
        return $out;
    }

    private static function decodeValue(array $v): mixed
    {
        return match (true) {
            array_key_exists('stringValue', $v) => $v['stringValue'],
            array_key_exists('integerValue', $v) => (int) $v['integerValue'],
            array_key_exists('doubleValue', $v) => (float) $v['doubleValue'],
            array_key_exists('booleanValue', $v) => (bool) $v['booleanValue'],
            array_key_exists('timestampValue', $v) => $v['timestampValue'],
            array_key_exists('arrayValue', $v) => array_map([self::class, 'decodeValue'], $v['arrayValue']['values'] ?? []),
            array_key_exists('mapValue', $v) => self::decodeFields($v['mapValue']['fields'] ?? []),
            default => null,
        };
    }

    public static function encodeFields(array $fields): array
    {
        $out = [];
        foreach ($fields as $k => $v) {
            $out[$k] = self::encodeValue($v);
        }
        return $out;
    }

    private static function encodeValue(mixed $v): array
    {
        return match (true) {
            $v === null => ['nullValue' => null],
            is_bool($v) => ['booleanValue' => $v],
            is_int($v) => ['integerValue' => (string) $v],
            is_float($v) => ['doubleValue' => $v],
            $v instanceof \DateTimeInterface => ['timestampValue' => $v->format('Y-m-d\TH:i:s.v\Z')],
            is_array($v) && array_is_list($v) => ['arrayValue' => ['values' => array_map([self::class, 'encodeValue'], $v)]],
            is_array($v) => ['mapValue' => ['fields' => self::encodeFields($v)]],
            default => ['stringValue' => (string) $v],
        };
    }

    public static function now(): \DateTimeImmutable
    {
        return new \DateTimeImmutable('now', new \DateTimeZone('UTC'));
    }
}

final class HttpNotFound extends RuntimeException
{
}
