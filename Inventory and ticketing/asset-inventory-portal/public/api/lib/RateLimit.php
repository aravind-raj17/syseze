<?php

declare(strict_types=1);

namespace Syseze\PortalApi;

/** Simple fixed-window per-key rate limiter backed by temp files. */
final class RateLimit
{
    public static function hit(string $bucket, string $key, int $max, int $windowSeconds): bool
    {
        $dir = sys_get_temp_dir() . '/syseze-portal-rl';
        if (!is_dir($dir)) {
            @mkdir($dir, 0700, true);
        }
        $file = $dir . '/' . hash('sha256', $bucket . '|' . $key);
        $now = time();
        $fh = @fopen($file, 'c+');
        if (!$fh) {
            return true; // fail open on storage problems rather than block support
        }
        flock($fh, LOCK_EX);
        $data = json_decode((string) stream_get_contents($fh), true) ?: ['start' => $now, 'count' => 0];
        if ($now - (int) $data['start'] >= $windowSeconds) {
            $data = ['start' => $now, 'count' => 0];
        }
        $data['count']++;
        ftruncate($fh, 0);
        rewind($fh);
        fwrite($fh, json_encode($data));
        flock($fh, LOCK_UN);
        fclose($fh);
        return $data['count'] <= $max;
    }
}
