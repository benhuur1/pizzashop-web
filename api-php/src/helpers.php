<?php

declare(strict_types=1);

/**
 * Carrega a configuração: config.php (se existir) sobrescreve os padrões,
 * e variáveis de ambiente sobrescrevem tudo.
 */
function load_config(): array
{
    $defaults = [
        // Em produção (hospedagem compartilhada), use MySQL:
        //   'db_dsn' => 'mysql:host=localhost;dbname=pizzashop;charset=utf8mb4',
        'db_dsn' => 'mysql:host=localhost;dbname=pizzashop;charset=utf8mb4',
        'db_user' => 'root',
        'db_pass' => '',
        'front_url' => 'http://localhost:5173',
        'api_url' => '',   // vazio = detecta automaticamente pela requisição
        'auth_secret' => 'pizzashop-dev-secret',
        'cookie_secure' => false, // true quando o site estiver em HTTPS
    ];

    $fileConfig = [];
    $configPath = dirname(__DIR__) . '/config.php';

    if (file_exists($configPath)) {
        $fileConfig = require $configPath;
    }

    $config = array_merge($defaults, $fileConfig);

    $envMap = [
        'db_dsn' => 'DB_DSN',
        'db_user' => 'DB_USER',
        'db_pass' => 'DB_PASS',
        'front_url' => 'FRONT_URL',
        'api_url' => 'API_URL',
        'auth_secret' => 'AUTH_SECRET',
    ];

    foreach ($envMap as $key => $envName) {
        $value = getenv($envName);
        if ($value !== false && $value !== '') {
            $config[$key] = $value;
        }
    }

    $cookieSecure = getenv('COOKIE_SECURE');
    if ($cookieSecure !== false && $cookieSecure !== '') {
        $config['cookie_secure'] = filter_var($cookieSecure, FILTER_VALIDATE_BOOLEAN);
    }

    return $config;
}

function json_response(mixed $data, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function no_content(int $status = 204): never
{
    http_response_code($status);
    exit;
}

function error_response(string $message, int $status): never
{
    json_response(['message' => $message], $status);
}

function json_input(): array
{
    $raw = file_get_contents('php://input');
    $data = json_decode($raw ?: '{}', true);

    return is_array($data) ? $data : [];
}

function uuid4(): string
{
    $bytes = random_bytes(16);
    $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
    $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);

    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
}

function now_iso(): string
{
    return gmdate('Y-m-d\TH:i:s.v\Z');
}

/**
 * URL base da API (para montar o magic link). Usa config['api_url'] se
 * definido; caso contrário detecta pelo host da requisição atual.
 */
function api_base_url(array $config): string
{
    if ($config['api_url'] !== '') {
        return rtrim($config['api_url'], '/');
    }

    $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
    $script = $_SERVER['SCRIPT_NAME'] ?? '/index.php';
    $basePath = rtrim(str_replace('\\', '/', dirname($script)), '/.');

    return "{$scheme}://{$host}{$basePath}";
}

/**
 * Caminho da rota, já sem o diretório onde o index.php está instalado
 * (suporta deploy em subpasta, ex.: /api/index.php → /orders).
 */
function route_path(): string
{
    $uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?? '/';
    $script = $_SERVER['SCRIPT_NAME'] ?? '/index.php';
    $basePath = rtrim(str_replace('\\', '/', dirname($script)), '/.');

    if ($basePath !== '' && str_starts_with($uri, $basePath)) {
        $uri = substr($uri, strlen($basePath));
    }

    // Também remove /index.php se acessado diretamente
    if (str_starts_with($uri, '/index.php')) {
        $uri = substr($uri, strlen('/index.php'));
    }

    return $uri === '' ? '/' : $uri;
}

function handle_cors(array $config): void
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $allowed = [
        rtrim($config['front_url'], '/'),
        'http://localhost:5173',
        'http://127.0.0.1:5173',
    ];

    if (in_array(rtrim($origin, '/'), $allowed, true)) {
        header("Access-Control-Allow-Origin: {$origin}");
        header('Access-Control-Allow-Credentials: true');
        header('Vary: Origin');
    }

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
        header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type');
        header('Access-Control-Max-Age: 86400');
        no_content(204);
    }
}
