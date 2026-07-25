# API PHP (usada no modo desenvolvimento, com o código montado por bind mount)
FROM php:8.3-apache

RUN docker-php-ext-install pdo_mysql \
    && a2enmod rewrite \
    && sed -i 's/AllowOverride None/AllowOverride All/g' /etc/apache2/apache2.conf

COPY api-php/ /var/www/html/
