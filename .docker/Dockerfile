FROM php:8.3-apache

RUN docker-php-ext-install mysqli \
 && a2enmod rewrite

# The stock image ships AllowOverride None, which switches off every .htaccess
# in this project — including the rule that stops PHP running inside uploads/.
# Tested: without this line, a PHP file dropped in uploads/ executes.
RUN sed -ri 's|AllowOverride None|AllowOverride All|g' /etc/apache2/apache2.conf

RUN printf 'display_errors=Off\nupload_max_filesize=4M\npost_max_size=8M\n' \
    > /usr/local/etc/php/conf.d/election.ini
