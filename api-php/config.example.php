<?php

// Copie este arquivo para config.php e preencha com os dados da sua hospedagem.
return [
    // Dados do MySQL (crie o banco e o usuário no painel da hospedagem)
    'db_dsn' => 'mysql:host=localhost;dbname=SEU_BANCO;charset=utf8mb4',
    'db_user' => 'SEU_USUARIO',
    'db_pass' => 'SUA_SENHA',

    // URL onde o frontend está hospedado (para CORS e redirect pós-login)
    'front_url' => 'https://seusite.com.br',

    // URL pública desta API (deixe '' para detectar automaticamente)
    'api_url' => '',

    // Troque por uma chave longa e aleatória em produção!
    'auth_secret' => 'TROQUE-ESTA-CHAVE',

    // true quando o site estiver em HTTPS (recomendado em produção)
    'cookie_secure' => true,
];
