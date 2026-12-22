FROM node:20-alpine AS frontend-build

WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM node:20-alpine AS backend-build

WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci
COPY backend/ ./
RUN npm run build

FROM node:20-alpine AS runtime

WORKDIR /app/backend
ENV NODE_ENV=production
ENV COOKIE_SECURE=true

COPY backend/package*.json ./
RUN npm ci --omit=dev
COPY backend/migrations/ ./migrations/
COPY --from=backend-build /app/backend/dist/ ./dist/
COPY --from=frontend-build /app/frontend/dist/ ./public/

CMD ["npm", "run", "start:deploy"]
