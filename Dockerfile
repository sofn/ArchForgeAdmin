FROM node:22-alpine AS build-stage

WORKDIR /app
RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack install && pnpm install --frozen-lockfile --config.fetch-timeout=300000

COPY . .
RUN pnpm build

FROM nginxinc/nginx-unprivileged:stable-alpine AS production-stage

COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build-stage --chown=nginx:nginx /app/dist /usr/share/nginx/html
EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
