FROM nginx:1.27-alpine
RUN apk add --no-cache openssl
COPY entrypoint.sh /docker-entrypoint.d/99-gen-cert.sh
COPY default.conf.template /etc/nginx/templates/default.conf.template
RUN chmod +x /docker-entrypoint.d/99-gen-cert.sh
