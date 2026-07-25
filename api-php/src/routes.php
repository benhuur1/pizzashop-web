<?php

declare(strict_types=1);

const ORDER_STATUSES = ['pending', 'canceled', 'processing', 'delivering', 'delivered'];
const ORDER_CHANNELS = ['balcao', 'whatsapp', 'ifood', '99food'];
const AUTH_LINK_MAX_AGE_SECONDS = 60 * 15;

const STATUS_TRANSITIONS = [
    'approve' => ['from' => ['pending'], 'to' => 'processing'],
    'dispatch' => ['from' => ['processing'], 'to' => 'delivering'],
    'deliver' => ['from' => ['delivering'], 'to' => 'delivered'],
    'cancel' => ['from' => ['pending', 'processing'], 'to' => 'canceled'],
];

function percent_diff(int|float $current, int|float $previous): ?float
{
    if ($previous == 0) {
        return null;
    }

    return round($current / $previous * 100, 2) - 100;
}

function dispatch_route(string $method, string $path, PDO $pdo, array $config): void
{
    // --- Autenticação e conta ----------------------------------------------

    if ($method === 'POST' && $path === '/restaurants') {
        $body = json_input();
        $restaurantName = trim((string) ($body['restaurantName'] ?? ''));
        $managerName = trim((string) ($body['managerName'] ?? ''));
        $email = strtolower(trim((string) ($body['email'] ?? '')));
        $phone = trim((string) ($body['phone'] ?? ''));

        if ($restaurantName === '' || $managerName === '' || $phone === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            error_response('Invalid payload.', 400);
        }

        $stmt = $pdo->prepare('SELECT id FROM users WHERE email = ?');
        $stmt->execute([$email]);
        if ($stmt->fetch()) {
            error_response('E-mail already registered.', 409);
        }

        $now = now_iso();
        $managerId = uuid4();
        $pdo->prepare('INSERT INTO users (id, name, email, phone, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
            ->execute([$managerId, $managerName, $email, $phone, 'manager', $now, $now]);
        $pdo->prepare('INSERT INTO restaurants (id, name, manager_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
            ->execute([uuid4(), $restaurantName, $managerId, $now, $now]);

        no_content(204);
    }

    if ($method === 'POST' && $path === '/authenticate') {
        $body = json_input();
        $email = strtolower(trim((string) ($body['email'] ?? '')));

        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            error_response('Invalid payload.', 400);
        }

        $stmt = $pdo->prepare("SELECT id FROM users WHERE email = ? AND role = 'manager'");
        $stmt->execute([$email]);
        $user = $stmt->fetch();

        if (!$user) {
            error_response('Invalid credentials.', 401);
        }

        $code = uuid4();
        $pdo->prepare('INSERT INTO auth_links (id, code, user_id, created_at) VALUES (?, ?, ?, ?)')
            ->execute([uuid4(), $code, $user['id'], now_iso()]);

        $authLinkUrl = api_base_url($config)
            . '/auth-links/authenticate?code=' . urlencode($code)
            . '&redirect=' . urlencode($config['front_url']);

        error_log("[auth] Magic link para {$email}: {$authLinkUrl}");

        // Sem provedor de e-mail configurado, o link é devolvido na resposta
        // para o frontend completar o login em desenvolvimento.
        json_response(['authLinkUrl' => $authLinkUrl]);
    }

    if ($method === 'GET' && $path === '/auth-links/authenticate') {
        $code = (string) ($_GET['code'] ?? '');
        $redirect = (string) ($_GET['redirect'] ?? '');

        if ($code === '') {
            error_response('Invalid auth link.', 400);
        }

        $stmt = $pdo->prepare('SELECT id, user_id, created_at FROM auth_links WHERE code = ?');
        $stmt->execute([$code]);
        $authLink = $stmt->fetch();

        if (!$authLink) {
            error_response('Invalid auth link.', 401);
        }

        $age = time() - strtotime($authLink['created_at']);
        if ($age > AUTH_LINK_MAX_AGE_SECONDS) {
            error_response('Expired auth link.', 401);
        }

        $stmt = $pdo->prepare('SELECT id FROM restaurants WHERE manager_id = ?');
        $stmt->execute([$authLink['user_id']]);
        $restaurant = $stmt->fetch();

        if (!$restaurant) {
            error_response('User does not manage a restaurant.', 401);
        }

        $pdo->prepare('DELETE FROM auth_links WHERE id = ?')->execute([$authLink['id']]);

        $token = create_session_token($config, $authLink['user_id'], $restaurant['id']);
        set_auth_cookie($config, $token);

        $target = filter_var($redirect, FILTER_VALIDATE_URL) ? $redirect : $config['front_url'];
        header("Location: {$target}", true, 302);
        exit;
    }

    if ($method === 'POST' && $path === '/sign-out') {
        clear_auth_cookie($config);
        no_content(204);
    }

    if ($method === 'GET' && $path === '/me') {
        $session = require_auth($config);
        $stmt = $pdo->prepare(
            'SELECT id, name, email, phone, role, created_at AS createdAt, updated_at AS updatedAt FROM users WHERE id = ?',
        );
        $stmt->execute([$session['sub']]);
        $user = $stmt->fetch();

        if (!$user) {
            error_response('Unauthorized.', 401);
        }

        json_response($user);
    }

    if ($method === 'GET' && $path === '/managed-restaurant') {
        $session = require_auth($config);
        $stmt = $pdo->prepare(
            'SELECT id, name, description, manager_id AS managerId, created_at AS createdAt, updated_at AS updatedAt FROM restaurants WHERE id = ?',
        );
        $stmt->execute([$session['restaurantId']]);
        $restaurant = $stmt->fetch();

        if (!$restaurant) {
            error_response('Restaurant not found.', 404);
        }

        json_response($restaurant);
    }

    if ($method === 'PUT' && $path === '/profile') {
        $session = require_auth($config);
        $body = json_input();
        $name = trim((string) ($body['name'] ?? ''));
        $description = $body['description'] ?? null;

        if ($name === '') {
            error_response('Invalid payload.', 400);
        }

        $pdo->prepare('UPDATE restaurants SET name = ?, description = ?, updated_at = ? WHERE id = ?')
            ->execute([$name, $description !== null ? (string) $description : null, now_iso(), $session['restaurantId']]);

        no_content(204);
    }

    // --- Pedidos ------------------------------------------------------------

    if ($method === 'GET' && $path === '/orders') {
        $session = require_auth($config);

        $pageIndex = max(0, (int) ($_GET['pageIndex'] ?? 0));
        $orderId = trim((string) ($_GET['orderId'] ?? ''));
        $customerName = trim((string) ($_GET['customerName'] ?? ''));
        $status = (string) ($_GET['status'] ?? '');
        $channel = (string) ($_GET['channel'] ?? '');
        $perPage = 10;

        if ($status !== '' && !in_array($status, ORDER_STATUSES, true)) {
            error_response('Invalid query.', 400);
        }
        if ($channel !== '' && !in_array($channel, ORDER_CHANNELS, true)) {
            error_response('Invalid query.', 400);
        }

        $conditions = ['o.restaurant_id = ?'];
        $params = [$session['restaurantId']];

        if ($orderId !== '') {
            $conditions[] = 'o.id LIKE ?';
            $params[] = "%{$orderId}%";
        }
        if ($customerName !== '') {
            $conditions[] = 'u.name LIKE ?';
            $params[] = "%{$customerName}%";
        }
        if ($status !== '') {
            $conditions[] = 'o.status = ?';
            $params[] = $status;
        }
        if ($channel !== '') {
            $conditions[] = 'o.channel = ?';
            $params[] = $channel;
        }

        $where = implode(' AND ', $conditions);

        $stmt = $pdo->prepare(
            "SELECT COUNT(*) AS totalCount
             FROM orders o JOIN users u ON u.id = o.customer_id
             WHERE {$where}",
        );
        $stmt->execute($params);
        $totalCount = (int) $stmt->fetch()['totalCount'];

        $stmt = $pdo->prepare(
            "SELECT o.id AS orderId, o.created_at AS createdAt, o.status, o.channel,
                    u.name AS customerName, o.total_in_cents AS total
             FROM orders o JOIN users u ON u.id = o.customer_id
             WHERE {$where}
             ORDER BY
               CASE o.status
                 WHEN 'pending' THEN 0
                 WHEN 'processing' THEN 1
                 WHEN 'delivering' THEN 2
                 WHEN 'delivered' THEN 3
                 WHEN 'canceled' THEN 4
               END,
               o.created_at DESC
             LIMIT " . $perPage . ' OFFSET ' . ($pageIndex * $perPage),
        );
        $stmt->execute($params);

        $orders = array_map(static function (array $row): array {
            $row['total'] = (int) $row['total'];
            return $row;
        }, $stmt->fetchAll());

        json_response([
            'orders' => $orders,
            'meta' => ['pageIndex' => $pageIndex, 'perPage' => $perPage, 'totalCount' => $totalCount],
        ]);
    }

    if ($method === 'POST' && $path === '/orders') {
        $session = require_auth($config);
        $body = json_input();

        $customerName = trim((string) ($body['customerName'] ?? ''));
        $channel = (string) ($body['channel'] ?? 'balcao');
        $items = $body['items'] ?? [];

        if ($customerName === '' || !in_array($channel, ORDER_CHANNELS, true) || !is_array($items) || count($items) === 0) {
            error_response('Invalid payload.', 400);
        }

        $resolvedItems = [];
        $productStmt = $pdo->prepare(
            'SELECT id, price_in_cents AS priceInCents FROM products WHERE id = ? AND restaurant_id = ? AND active = 1',
        );

        foreach ($items as $item) {
            $productId = (string) ($item['productId'] ?? '');
            $quantity = (int) ($item['quantity'] ?? 0);

            if ($productId === '' || $quantity < 1 || $quantity > 99) {
                error_response('Invalid payload.', 400);
            }

            $productStmt->execute([$productId, $session['restaurantId']]);
            $product = $productStmt->fetch();

            if (!$product) {
                error_response('Unknown product in order.', 400);
            }

            $resolvedItems[] = ['product' => $product, 'quantity' => $quantity];
        }

        // Reusa o cliente pelo nome ou cria um novo registro
        $stmt = $pdo->prepare("SELECT id FROM users WHERE name = ? AND role = 'customer'");
        $stmt->execute([$customerName]);
        $customer = $stmt->fetch();

        if (!$customer) {
            $customerId = uuid4();
            $now = now_iso();
            $pdo->prepare('INSERT INTO users (id, name, email, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
                ->execute([$customerId, $customerName, "{$customerId}@cliente.local", 'customer', $now, $now]);
            $customer = ['id' => $customerId];
        }

        $orderId = uuid4();
        $total = 0;
        foreach ($resolvedItems as $item) {
            $total += (int) $item['product']['priceInCents'] * $item['quantity'];
        }

        $pdo->prepare(
            'INSERT INTO orders (id, restaurant_id, customer_id, status, channel, total_in_cents, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        )->execute([$orderId, $session['restaurantId'], $customer['id'], 'pending', $channel, $total, now_iso()]);

        $insertItem = $pdo->prepare(
            'INSERT INTO order_items (id, order_id, product_id, price_in_cents, quantity) VALUES (?, ?, ?, ?, ?)',
        );
        foreach ($resolvedItems as $item) {
            $insertItem->execute([uuid4(), $orderId, $item['product']['id'], $item['product']['priceInCents'], $item['quantity']]);
        }

        json_response(['orderId' => $orderId], 201);
    }

    // Transições de status: PATCH /orders/{id}/{approve|dispatch|deliver|cancel}
    if ($method === 'PATCH' && preg_match('#^/orders/([^/]+)/(approve|dispatch|deliver|cancel)$#', $path, $matches)) {
        $session = require_auth($config);
        [, $orderId, $action] = $matches;
        $transition = STATUS_TRANSITIONS[$action];

        $stmt = $pdo->prepare('SELECT id, status FROM orders WHERE id = ? AND restaurant_id = ?');
        $stmt->execute([$orderId, $session['restaurantId']]);
        $order = $stmt->fetch();

        if (!$order) {
            error_response('Order not found.', 404);
        }

        if (!in_array($order['status'], $transition['from'], true)) {
            error_response("Order cannot transition from \"{$order['status']}\" via \"{$action}\".", 400);
        }

        $pdo->prepare('UPDATE orders SET status = ? WHERE id = ?')->execute([$transition['to'], $order['id']]);

        no_content(204);
    }

    if ($method === 'GET' && preg_match('#^/orders/([^/]+)$#', $path, $matches)) {
        $session = require_auth($config);

        $stmt = $pdo->prepare(
            'SELECT o.id, o.created_at AS createdAt, o.status, o.channel,
                    o.total_in_cents AS totalInCents,
                    u.name AS customerName, u.email AS customerEmail, u.phone AS customerPhone
             FROM orders o JOIN users u ON u.id = o.customer_id
             WHERE o.id = ? AND o.restaurant_id = ?',
        );
        $stmt->execute([$matches[1], $session['restaurantId']]);
        $order = $stmt->fetch();

        if (!$order) {
            error_response('Order not found.', 404);
        }

        $stmt = $pdo->prepare(
            'SELECT oi.id, oi.price_in_cents AS priceInCents, oi.quantity, p.name AS productName
             FROM order_items oi JOIN products p ON p.id = oi.product_id
             WHERE oi.order_id = ?',
        );
        $stmt->execute([$order['id']]);

        $orderItems = array_map(static fn (array $item): array => [
            'id' => $item['id'],
            'priceInCents' => (int) $item['priceInCents'],
            'quantity' => (int) $item['quantity'],
            'product' => ['name' => $item['productName']],
        ], $stmt->fetchAll());

        json_response([
            'id' => $order['id'],
            'createdAt' => $order['createdAt'],
            'status' => $order['status'],
            'channel' => $order['channel'],
            'totalInCents' => (int) $order['totalInCents'],
            'customer' => [
                'name' => $order['customerName'],
                'email' => $order['customerEmail'],
                'phone' => $order['customerPhone'],
            ],
            'orderItems' => $orderItems,
        ]);
    }

    // --- Produtos (cardápio) ------------------------------------------------

    if ($method === 'GET' && $path === '/products') {
        $session = require_auth($config);
        $stmt = $pdo->prepare(
            'SELECT id, name, description, price_in_cents AS priceInCents
             FROM products WHERE restaurant_id = ? AND active = 1 ORDER BY name',
        );
        $stmt->execute([$session['restaurantId']]);

        $products = array_map(static function (array $row): array {
            $row['priceInCents'] = (int) $row['priceInCents'];
            return $row;
        }, $stmt->fetchAll());

        json_response($products);
    }

    if ($method === 'POST' && $path === '/products') {
        $session = require_auth($config);
        $body = json_input();
        $name = trim((string) ($body['name'] ?? ''));
        $priceInCents = $body['priceInCents'] ?? null;

        if ($name === '' || !is_numeric($priceInCents) || (int) $priceInCents < 0) {
            error_response('Invalid payload.', 400);
        }

        $id = uuid4();
        $pdo->prepare('INSERT INTO products (id, restaurant_id, name, description, price_in_cents) VALUES (?, ?, ?, ?, ?)')
            ->execute([$id, $session['restaurantId'], $name, $body['description'] ?? null, (int) $priceInCents]);

        json_response(['id' => $id], 201);
    }

    if ($method === 'PUT' && preg_match('#^/products/([^/]+)$#', $path, $matches)) {
        $session = require_auth($config);
        $body = json_input();
        $name = trim((string) ($body['name'] ?? ''));
        $priceInCents = $body['priceInCents'] ?? null;

        if ($name === '' || !is_numeric($priceInCents) || (int) $priceInCents < 0) {
            error_response('Invalid payload.', 400);
        }

        $stmt = $pdo->prepare(
            'UPDATE products SET name = ?, description = ?, price_in_cents = ?
             WHERE id = ? AND restaurant_id = ? AND active = 1',
        );
        $stmt->execute([$name, $body['description'] ?? null, (int) $priceInCents, $matches[1], $session['restaurantId']]);

        if ($stmt->rowCount() === 0) {
            error_response('Product not found.', 404);
        }

        no_content(204);
    }

    if ($method === 'DELETE' && preg_match('#^/products/([^/]+)$#', $path, $matches)) {
        $session = require_auth($config);

        // Soft delete: pedidos antigos continuam referenciando o produto
        $stmt = $pdo->prepare('UPDATE products SET active = 0 WHERE id = ? AND restaurant_id = ? AND active = 1');
        $stmt->execute([$matches[1], $session['restaurantId']]);

        if ($stmt->rowCount() === 0) {
            error_response('Product not found.', 404);
        }

        no_content(204);
    }

    // --- Métricas -----------------------------------------------------------
    // Datas são strings ISO UTC: SUBSTR(created_at, 1, 7) = 'YYYY-MM' e
    // SUBSTR(created_at, 1, 10) = 'YYYY-MM-DD' funcionam em MySQL e SQLite.

    if ($method === 'GET' && $path === '/metrics/month-receipt') {
        $session = require_auth($config);
        [$current, $previous] = month_metric(
            $pdo,
            $session['restaurantId'],
            "SELECT SUBSTR(created_at, 1, 7) AS m, SUM(total_in_cents) AS value
             FROM orders WHERE restaurant_id = ? AND status != 'canceled' GROUP BY m",
        );

        json_response(['receipt' => $current, 'diffFromLastMonth' => percent_diff($current, $previous)]);
    }

    if ($method === 'GET' && $path === '/metrics/month-orders-amount') {
        $session = require_auth($config);
        [$current, $previous] = month_metric(
            $pdo,
            $session['restaurantId'],
            'SELECT SUBSTR(created_at, 1, 7) AS m, COUNT(*) AS value
             FROM orders WHERE restaurant_id = ? GROUP BY m',
        );

        json_response(['amount' => $current, 'diffFromLastMonth' => percent_diff($current, $previous)]);
    }

    if ($method === 'GET' && $path === '/metrics/month-canceled-orders-amount') {
        $session = require_auth($config);
        [$current, $previous] = month_metric(
            $pdo,
            $session['restaurantId'],
            "SELECT SUBSTR(created_at, 1, 7) AS m, COUNT(*) AS value
             FROM orders WHERE restaurant_id = ? AND status = 'canceled' GROUP BY m",
        );

        json_response(['amount' => $current, 'diffFromLastMonth' => percent_diff($current, $previous)]);
    }

    if ($method === 'GET' && $path === '/metrics/day-orders-amount') {
        $session = require_auth($config);
        $today = gmdate('Y-m-d');
        $yesterday = gmdate('Y-m-d', time() - 86400);

        $stmt = $pdo->prepare(
            'SELECT SUBSTR(created_at, 1, 10) AS d, COUNT(*) AS value
             FROM orders WHERE restaurant_id = ? AND created_at >= ? GROUP BY d',
        );
        $stmt->execute([$session['restaurantId'], $yesterday]);

        $byDay = [];
        foreach ($stmt->fetchAll() as $row) {
            $byDay[$row['d']] = (int) $row['value'];
        }

        $current = $byDay[$today] ?? 0;
        $previous = $byDay[$yesterday] ?? 0;

        json_response(['amount' => $current, 'diffFromYesterday' => percent_diff($current, $previous)]);
    }

    if ($method === 'GET' && $path === '/metrics/popular-products') {
        $session = require_auth($config);
        $stmt = $pdo->prepare(
            "SELECT p.name AS product, SUM(oi.quantity) AS amount
             FROM order_items oi
             JOIN products p ON p.id = oi.product_id
             JOIN orders o ON o.id = oi.order_id
             WHERE o.restaurant_id = ? AND o.status != 'canceled'
             GROUP BY p.name ORDER BY amount DESC LIMIT 5",
        );
        $stmt->execute([$session['restaurantId']]);

        $rows = array_map(static function (array $row): array {
            $row['amount'] = (int) $row['amount'];
            return $row;
        }, $stmt->fetchAll());

        json_response($rows);
    }

    if ($method === 'GET' && $path === '/metrics/daily-receipt-in-period') {
        $session = require_auth($config);

        $to = (string) ($_GET['to'] ?? gmdate('Y-m-d'));
        $from = (string) ($_GET['from'] ?? gmdate('Y-m-d', strtotime($to) - 6 * 86400));

        $fromTs = strtotime($from);
        $toTs = strtotime($to);

        if ($fromTs === false || $toTs === false) {
            error_response('Invalid query.', 400);
        }

        $periodDays = (int) round(($toTs - $fromTs) / 86400);

        if ($periodDays < 0 || $periodDays > 90) {
            error_response('Period must be between 0 and 90 days.', 400);
        }

        $stmt = $pdo->prepare(
            "SELECT SUBSTR(created_at, 1, 10) AS d, SUM(total_in_cents) AS receipt
             FROM orders
             WHERE restaurant_id = ? AND status != 'canceled'
               AND SUBSTR(created_at, 1, 10) BETWEEN ? AND ?
             GROUP BY d",
        );
        $stmt->execute([$session['restaurantId'], $from, $to]);

        $byDay = [];
        foreach ($stmt->fetchAll() as $row) {
            $byDay[$row['d']] = (int) $row['receipt'];
        }

        $result = [];
        for ($i = 0; $i <= $periodDays; $i++) {
            $key = gmdate('Y-m-d', $fromTs + $i * 86400);
            $result[] = [
                'date' => gmdate('d/m', $fromTs + $i * 86400),
                'receipt' => $byDay[$key] ?? 0,
            ];
        }

        json_response($result);
    }

    error_response('Not found.', 404);
}

/** Devolve [valorDoMêsAtual, valorDoMêsAnterior] para uma query agrupada por mês. */
function month_metric(PDO $pdo, string $restaurantId, string $sql): array
{
    $stmt = $pdo->prepare($sql);
    $stmt->execute([$restaurantId]);

    $byMonth = [];
    foreach ($stmt->fetchAll() as $row) {
        $byMonth[$row['m']] = (int) $row['value'];
    }

    $currentMonth = gmdate('Y-m');
    $previousMonth = gmdate('Y-m', strtotime(gmdate('Y-m-01') . ' -1 month'));

    return [$byMonth[$currentMonth] ?? 0, $byMonth[$previousMonth] ?? 0];
}
