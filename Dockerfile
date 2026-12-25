FROM node:22-bookworm AS web
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
ARG VITE_API_BASE_URL=""
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm run build

FROM node:22-bookworm
WORKDIR /app/backend
COPY backend/package*.json ./
COPY backend/prisma ./prisma
RUN npm ci
COPY backend/ ./
RUN npm run build
COPY --from=web /app/frontend/dist /app/frontend/dist
ENV HOST=0.0.0.0 PORT=3000
USER node
EXPOSE 3000
CMD ["node","dist/index.js"]
