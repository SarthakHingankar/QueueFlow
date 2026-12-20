# Stage 1: Build the React frontend.
FROM node:22.21.1-bookworm-slim AS client-build

WORKDIR /app/client

COPY client/package.json client/package-lock.json ./

RUN npm ci

COPY client/ ./

RUN npm run build


# Stage 2: Production application.
FROM node:22.21.1-bookworm-slim AS production

ENV NODE_ENV=production

WORKDIR /app/server

COPY server/package.json server/package-lock.json ./

RUN npm ci --omit=dev

COPY server/ ./

COPY --from=client-build /app/client/dist /app/client/dist

USER node

EXPOSE 3000

CMD ["sh", "-c", "npm run seed && exec node index.js"]