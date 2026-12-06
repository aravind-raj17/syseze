<?php

declare(strict_types=1);

namespace Syseze\PortalApi;

/**
 * Password-vault encryption. Secrets are encrypted here with AES-256-GCM
 * before they reach Firestore, using VAULT_KEY from the private server .env
 * (32 random bytes, base64). Firestore only ever holds ciphertext, and the
 * rules deny every browser read of vaultSecrets, so the plain text exists
 * only inside this API for the moment it is returned to an allowed caller.
 *
 * The entry id is bound in as additional authenticated data, so a ciphertext
 * cannot be copied onto another entry. Losing VAULT_KEY makes every stored
 * secret unrecoverable: keep a copy of it somewhere safe.
 */
final class Vault
{
    private const CIPHER = 'aes-256-gcm';

    public static function configured(): bool
    {
        return self::key() !== null;
    }

    private static function key(): ?string
    {
        $raw = base64_decode((string) Config::env('VAULT_KEY', ''), true);
        return ($raw !== false && strlen($raw) === 32) ? $raw : null;
    }

    /** @param array{password:string,notes:string} $secret */
    public static function encrypt(array $secret, string $entryId): array
    {
        $key = self::key();
        if ($key === null) {
            throw new \RuntimeException('VAULT_KEY is not configured.');
        }
        $iv = random_bytes(12);
        $tag = '';
        $ct = openssl_encrypt(json_encode($secret, JSON_UNESCAPED_UNICODE), self::CIPHER, $key, OPENSSL_RAW_DATA, $iv, $tag, 'vault:' . $entryId, 16);
        if ($ct === false) {
            throw new \RuntimeException('Encryption failed.');
        }
        return ['v' => 1, 'iv' => base64_encode($iv), 'tag' => base64_encode($tag), 'ct' => base64_encode($ct)];
    }

    /** @return array{password:string,notes:string} */
    public static function decrypt(array $doc, string $entryId): array
    {
        $key = self::key();
        if ($key === null) {
            throw new \RuntimeException('VAULT_KEY is not configured.');
        }
        $pt = openssl_decrypt(
            (string) base64_decode((string) ($doc['ct'] ?? ''), true),
            self::CIPHER,
            $key,
            OPENSSL_RAW_DATA,
            (string) base64_decode((string) ($doc['iv'] ?? ''), true),
            (string) base64_decode((string) ($doc['tag'] ?? ''), true),
            'vault:' . $entryId,
        );
        if ($pt === false) {
            throw new \RuntimeException('Could not decrypt this secret.');
        }
        $d = json_decode($pt, true);
        return ['password' => (string) ($d['password'] ?? ''), 'notes' => (string) ($d['notes'] ?? '')];
    }
}
