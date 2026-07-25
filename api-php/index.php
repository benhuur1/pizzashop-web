<?php

declare(strict_types=1);

require __DIR__ . '/src/helpers.php';
require __DIR__ . '/src/db.php';
require __DIR__ . '/src/auth.php';
require __DIR__ . '/src/seed.php';
require __DIR__ . '/src/routes.php';

$config = load_config();

handle_cors($config);

try {
    $pdo = db_connect($config);
    db_migrate($pdo);
    seed_if_empty($pdo);
} catch (PDOException $e) {
    error_log('[db] ' . $e->getMessage());
    error_response('Database connection failed. Check config.php.', 500);
}

try {
    dispatch_route($_SERVER['REQUEST_METHOD'] ?? 'GET', route_path(), $pdo, $config);
} catch (PDOException $e) {
    error_log('[db] ' . $e->getMessage());
    error_response('Internal server error.', 500);
}
