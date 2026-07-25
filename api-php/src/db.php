<?php

declare(strict_types=1);

function db_connect(array $config): PDO
{
    $pdo = new PDO($config['db_dsn'], $config['db_user'], $config['db_pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);

    if (str_starts_with($config['db_dsn'], 'sqlite:')) {
        $pdo->exec('PRAGMA foreign_keys = ON');
    }

    return $pdo;
}

/**
 * Cria as tabelas se não existirem. SQL portável entre MySQL e SQLite:
 * ids UUID em VARCHAR(36), datas como strings ISO-8601 UTC em VARCHAR(32)
 * (agrupamentos por mês/dia usam SUBSTR, que funciona nos dois bancos).
 */
function db_migrate(PDO $pdo): void
{
    $isMysql = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql';
    $suffix = $isMysql ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : '';

    $tables = [
        "CREATE TABLE IF NOT EXISTS users (
            id VARCHAR(36) NOT NULL PRIMARY KEY,
            name VARCHAR(191) NOT NULL,
            email VARCHAR(191) NOT NULL UNIQUE,
            phone VARCHAR(32) NULL,
            role VARCHAR(16) NOT NULL DEFAULT 'customer',
            created_at VARCHAR(32) NOT NULL,
            updated_at VARCHAR(32) NOT NULL
        ){$suffix}",
        "CREATE TABLE IF NOT EXISTS restaurants (
            id VARCHAR(36) NOT NULL PRIMARY KEY,
            name VARCHAR(191) NOT NULL,
            description TEXT NULL,
            manager_id VARCHAR(36) NULL,
            created_at VARCHAR(32) NOT NULL,
            updated_at VARCHAR(32) NOT NULL
        ){$suffix}",
        "CREATE TABLE IF NOT EXISTS auth_links (
            id VARCHAR(36) NOT NULL PRIMARY KEY,
            code VARCHAR(36) NOT NULL UNIQUE,
            user_id VARCHAR(36) NOT NULL,
            created_at VARCHAR(32) NOT NULL
        ){$suffix}",
        "CREATE TABLE IF NOT EXISTS products (
            id VARCHAR(36) NOT NULL PRIMARY KEY,
            restaurant_id VARCHAR(36) NOT NULL,
            name VARCHAR(191) NOT NULL,
            description TEXT NULL,
            price_in_cents INT NOT NULL,
            active TINYINT NOT NULL DEFAULT 1
        ){$suffix}",
        "CREATE TABLE IF NOT EXISTS orders (
            id VARCHAR(36) NOT NULL PRIMARY KEY,
            restaurant_id VARCHAR(36) NOT NULL,
            customer_id VARCHAR(36) NOT NULL,
            status VARCHAR(16) NOT NULL DEFAULT 'pending',
            channel VARCHAR(16) NOT NULL DEFAULT 'balcao',
            total_in_cents INT NOT NULL,
            created_at VARCHAR(32) NOT NULL
        ){$suffix}",
        "CREATE TABLE IF NOT EXISTS order_items (
            id VARCHAR(36) NOT NULL PRIMARY KEY,
            order_id VARCHAR(36) NOT NULL,
            product_id VARCHAR(36) NOT NULL,
            price_in_cents INT NOT NULL,
            quantity INT NOT NULL
        ){$suffix}",
    ];

    foreach ($tables as $sql) {
        $pdo->exec($sql);
    }

    // Índices (ignora erro de índice já existente no MySQL, que não tem IF NOT EXISTS em versões antigas)
    $indexes = [
        'CREATE INDEX idx_orders_restaurant_created ON orders (restaurant_id, created_at)',
        'CREATE INDEX idx_order_items_order ON order_items (order_id)',
    ];

    foreach ($indexes as $sql) {
        try {
            $pdo->exec($sql);
        } catch (PDOException) {
            // índice já existe
        }
    }
}
