# pizzashop-api (PHP + MySQL)

Versão do backend em **PHP puro + MySQL**, com exatamente o mesmo contrato da versão Node (`../api`). Feita para rodar em **hospedagem compartilhada barata** (Hostinger, HostGator, KingHost etc.) — o cenário de menor custo para colocar o sistema no ar (~R$ 10–15/mês, geralmente com domínio incluso).

- PHP 8.1+ (recomendado 8.2+), sem framework e sem Composer — é só subir os arquivos
- PDO MySQL (ou SQLite para desenvolvimento local)
- Cria as tabelas e o seed de demonstração automaticamente na primeira requisição

## Deploy em hospedagem compartilhada (passo a passo)

**1. Crie o banco MySQL** no painel da hospedagem (cPanel/hPanel → "Bancos de dados MySQL"). Anote: nome do banco, usuário e senha.

**2. Envie os arquivos.** Pelo gerenciador de arquivos ou FTP, crie a pasta `api` dentro de `public_html` e envie para ela todo o conteúdo desta pasta (`index.php`, `.htaccess`, `src/`, `config.example.php`).

**3. Configure.** Renomeie `config.example.php` para `config.php` e preencha:

```php
return [
    'db_dsn' => 'mysql:host=localhost;dbname=SEU_BANCO;charset=utf8mb4',
    'db_user' => 'SEU_USUARIO',
    'db_pass' => 'SUA_SENHA',
    'front_url' => 'https://seusite.com.br',   // onde o frontend está
    'api_url' => '',                            // '' = detecta sozinho
    'auth_secret' => 'uma-chave-longa-e-aleatoria-aqui',
    'cookie_secure' => true,
];
```

**4. Teste.** Acesse `https://seusite.com.br/api/orders` no navegador — deve responder `{"message":"Unauthorized."}`. Isso confirma que a API está no ar (o banco é criado e populado automaticamente nesse primeiro acesso).

**5. Publique o frontend.** Na sua máquina, gere o build apontando para a API:

```sh
# na raiz do projeto
echo "VITE_API_URL=https://seusite.com.br/api" > .env
pnpm build
```

Envie o conteúdo da pasta `dist/` para `public_html/` (a raiz do site). Como frontend e API ficam no **mesmo domínio**, o cookie de login funciona sem configuração extra.

**6. Rota do React Router.** Para o site não dar 404 ao recarregar páginas internas, crie também um `.htaccess` em `public_html/` com:

```apache
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteCond %{REQUEST_URI} !^/api/
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteRule ^ index.html [L]
</IfModule>
```

Pronto: acesse o site e faça login com `admin@finotempero.com` (dados de demonstração). Para zerar os dados, basta apagar as tabelas no phpMyAdmin — elas são recriadas no próximo acesso.

## Desenvolvimento com Docker (MySQL incluso)

Na raiz do projeto, `docker compose up` já sobe esta API com MySQL, phpMyAdmin e o frontend — veja o [README principal](../README.md#como-rodar-com-docker-jeito-mais-simples). Neste modo a configuração vem de variáveis de ambiente (`DB_DSN`, `DB_USER`, `DB_PASS`, `FRONT_URL`, `AUTH_SECRET`, `COOKIE_SECURE`), que têm precedência sobre o `config.php`.

## Desenvolvimento local (sem MySQL)

```sh
cd api-php
cp config.example.php config.php
# edite config.php e use SQLite:
#   'db_dsn' => 'sqlite:' . __DIR__ . '/data/pizzashop.db',
#   'cookie_secure' => false,
#   'front_url' => 'http://localhost:5173',
php -S localhost:3333 index.php
```

O frontend (`pnpm dev`) já aponta para `http://localhost:3333` por padrão.

## Endpoints

Idênticos à versão Node — consulte a tabela no [README principal](../README.md#api).
