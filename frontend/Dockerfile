# VSSTOVS web client — React build served by nginx

# ---- build ----
FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- serve ----
FROM nginx:1.28-alpine
# The nginx image fills ${BACKEND_HOST}/${BACKEND_PORT} into this template
# at start-up and writes /etc/nginx/conf.d/default.conf.
ENV BACKEND_HOST=backend \
    BACKEND_PORT=4000 \
    NGINX_ENVSUBST_FILTER=^BACKEND_
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /src/dist /usr/share/nginx/html

EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=5 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
