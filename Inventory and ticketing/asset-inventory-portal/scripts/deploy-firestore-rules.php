<?php

declare(strict_types=1);

/**
 * Publishes firestore.rules via the Firebase Rules REST API using a service
 * account key (no firebase-tools / extra IAM roles needed).
 *
 *   php scripts/deploy-firestore-rules.php <service-account.json> [rules-file] [--dry-run]
 *
 * --dry-run compiles the rules on Firebase (reporting any errors) without
 * publishing them.
 */

$dryRun = in_array('--dry-run', $argv, true);
$args = array_values(array_filter(array_slice($argv, 1), fn ($a) => $a !== '--dry-run'));
[$saPath, $rulesPath] = [$args[0] ?? '', $args[1] ?? __DIR__ . '/../firestore.rules'];
$sa = json_decode((string) @file_get_contents($saPath), true);
$rules = (string) @file_get_contents($rulesPath);
if (!$sa || empty($sa['private_key']) || $rules === '') {
    fwrite(STDERR, "usage: php deploy-firestore-rules.php <service-account.json> [firestore.rules]\n");
    exit(2);
}
$project = $sa['project_id'];

function b64url(string $s): string { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }

function http(string $method, string $url, array $headers, ?string $body): array
{
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_HTTPHEADER => $headers, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 30]);
    if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
    $out = (string) curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return [$code, json_decode($out, true) ?? $out];
}

$now = time();
$unsigned = b64url(json_encode(['alg' => 'RS256', 'typ' => 'JWT'])) . '.' . b64url(json_encode([
    'iss' => $sa['client_email'], 'scope' => 'https://www.googleapis.com/auth/firebase',
    'aud' => 'https://oauth2.googleapis.com/token', 'iat' => $now, 'exp' => $now + 600,
]));
openssl_sign($unsigned, $sig, $sa['private_key'], 'SHA256');
[$code, $tok] = http('POST', 'https://oauth2.googleapis.com/token', ['Content-Type: application/x-www-form-urlencoded'],
    http_build_query(['grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer', 'assertion' => $unsigned . '.' . b64url($sig)]));
if ($code !== 200) { fwrite(STDERR, "token failed ($code): " . json_encode($tok) . "\n"); exit(1); }
$auth = ['Authorization: Bearer ' . $tok['access_token'], 'Content-Type: application/json'];
$base = "https://firebaserules.googleapis.com/v1/projects/{$project}";

// 1. Create (compile + validate) the ruleset.
[$code, $rs] = http('POST', "$base/rulesets", $auth, json_encode(['source' => ['files' => [['name' => 'firestore.rules', 'content' => $rules]]]]));
if ($code !== 200) { fwrite(STDERR, "ruleset rejected ($code): " . json_encode($rs, JSON_PRETTY_PRINT) . "\n"); exit(1); }
echo "Ruleset compiled: {$rs['name']}\n";
if ($dryRun) { echo "Dry run: not published.\n"; exit(0); }

// 2. Point the Firestore release at it.
$release = "projects/{$project}/releases/cloud.firestore";
[$code, $rel] = http('PATCH', "$base/releases/cloud.firestore", $auth, json_encode(['release' => ['name' => $release, 'rulesetName' => $rs['name']]]));
if ($code === 404) {
    [$code, $rel] = http('POST', "$base/releases", $auth, json_encode(['name' => $release, 'rulesetName' => $rs['name']]));
}
if ($code !== 200) { fwrite(STDERR, "release failed ($code): " . json_encode($rel) . "\n"); exit(1); }
echo "Published to Firestore: {$rel['rulesetName']} at {$rel['updateTime']}\n";
