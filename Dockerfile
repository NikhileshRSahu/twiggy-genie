# Backend and order simulator. Not built or run in the build sandbox.
FROM node:22-slim
WORKDIR /app
COPY . .
RUN npm ci
ENV NODE_ENV=production
USER node
CMD ["node", "apps/backend/server.ts"]
