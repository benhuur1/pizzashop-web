# Imagem de produção: um único Apache servindo o frontend compilado na raiz
# e a API PHP em /api — mesma origem, igual ao deploy em hospedagem compartilhada.

# --- Etapa 1: compila o frontend -------------------------------------------
FROM node:22-alpine AS build

WORKDIR /app

RUN npm install -g pnpm@10

COPY package.json pnpm-lock.yaml ./
RUN pnpm install

COPY . .
# Caminho relativo: o frontend chama a API na mesma origem
RUN VITE_API_URL=/api pnpm build

# --- Etapa 2: Apache + PHP --------------------------------------------------
FROM php:8.3-apache

RUN docker-php-ext-install pdo_mysql \
    && a2enmod rewrite \
    && sed -i 's/AllowOverride None/AllowOverride All/g' /etc/apache2/apache2.conf

COPY api-php/ /var/www/html/api/
COPY --from=build /app/dist/ /var/www/html/
COPY docker/spa.htaccess /var/www/html/.htaccess
