<?php

declare(strict_types=1);

const AUTH_COOKIE_NAME = 'auth';
const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 7; // 7 dias

function base64url_encode(string $data): string
{
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function base64url_decode(string $data): string|false
{
    return base64_decode(strtr($data, '-_', '+/'));
}

function create_session_token(array $config, string $userId, string $restaurantId): string
{
    $payload = base64url_encode(json_encode([
        'sub' => $userId,
        'restaurantId' => $restaurantId,
        'exp' => time() + SESSION_DURATION_SECONDS,
    ]));

    $signature = base64url_encode(
        hash_hmac('sha256', $payload, $config['auth_secret'], true),
    );

    return "{$payload}.{$signature}";
}

function verify_session_token(array $config, string $token): ?array
{
    $parts = explode('.', $token);

    if (count($parts) !== 2) {
        return null;
    }

    [$payload, $signature] = $parts;
    $expected = base64url_encode(
        hash_hmac('sha256', $payload, $config['auth_secret'], true),
    );

    if (!hash_equals($expected, $signature)) {
        return null;
    }

    $decoded = json_decode(base64url_decode($payload) ?: '', true);

    if (!is_array($decoded) || !isset($decoded['sub'], $decoded['restaurantId'], $decoded['exp'])) {
        return null;
    }

    if ((int) $decoded['exp'] < time()) {
        return null;
    }

    return $decoded;
}

function set_auth_cookie(array $config, string $token): void
{
    setcookie(AUTH_COOKIE_NAME, $token, [
        'expires' => time() + SESSION_DURATION_SECONDS,
        'path' => '/',
        'httponly' => true,
        'samesite' => 'Lax',
        'secure' => (bool) $config['cookie_secure'],
    ]);
}

function clear_auth_cookie(array $config): void
{
    setcookie(AUTH_COOKIE_NAME, '', [
        'expires' => time() - 3600,
        'path' => '/',
        'httponly' => true,
        'samesite' => 'Lax',
        'secure' => (bool) $config['cookie_secure'],
    ]);
}

/**
 * Exige sessão válida; devolve ['sub' => ..., 'restaurantId' => ...] ou
 * responde 401 e encerra.
 */
function require_auth(array $config): array
{
    $token = $_COOKIE[AUTH_COOKIE_NAME] ?? null;

    if (!is_string($token)) {
        error_response('Unauthorized.', 401);
    }

    $session = verify_session_token($config, $token);

    if ($session === null) {
        error_response('Unauthorized.', 401);
    }

    return $session;
}
