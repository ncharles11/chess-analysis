# syntax=docker/dockerfile:1.7
# Static SPA: build with Node, serve with unprivileged nginx (non-root, port 8080).
# NOTE: tags not verified by the scaffolder (no registry access) — pin to digests in CI.

FROM node:24-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY scripts ./scripts
# postinstall copies the Stockfish engine into public/engine/
RUN npm ci
COPY . .
ARG VITE_ENGINE_FLAVOR=lite-single
ARG VITE_ENGINE_DEPTH=16
ARG VITE_OLLAMA_BASE_URL=http://localhost:11434
ENV VITE_ENGINE_FLAVOR=$VITE_ENGINE_FLAVOR VITE_ENGINE_DEPTH=$VITE_ENGINE_DEPTH \
    VITE_OLLAMA_BASE_URL=$VITE_OLLAMA_BASE_URL
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.29-alpine AS runtime
# Rendered to /etc/nginx/conf.d/default.conf by the image's envsubst entrypoint step.
COPY docker/nginx.conf.template /etc/nginx/templates/default.conf.template
ENV API_UPSTREAM=api:3000 OLLAMA_UPSTREAM=ollama:11434 NGINX_RESOLVER=127.0.0.11
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
