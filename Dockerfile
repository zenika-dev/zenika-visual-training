# Image du site pour Coolify : génère le site statique, puis le sert avec nginx.
FROM node:26-alpine AS build
RUN npm install -g pnpm@12.25.1
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile
ARG NUXT_SITE_URL
RUN pnpm check && pnpm generate

FROM nginx:1-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/.output/public /usr/share/nginx/html
EXPOSE 80
