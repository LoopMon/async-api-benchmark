FROM node:24.22.3-alpine AS build

WORKDIR /app

COPY apps/node-api/package.json apps/node-api/package-lock.json ./
RUN npm ci

COPY apps/node-api/tsconfig.json ./
COPY apps/node-api/src ./src
RUN npm run build

FROM node:24.22.3-alpine AS runtime

ENV NODE_ENV=production
WORKDIR /app

COPY apps/node-api/package.json apps/node-api/package-lock.json ./
RUN npm ci --omit=dev

COPY --from=build /app/dist ./dist
COPY database/queries ./sql

EXPOSE 3000

CMD ["node", "dist/server.js"]

