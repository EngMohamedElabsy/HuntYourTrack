# HuntYourTrack - Modular Backend API Image
FROM node:20-alpine

WORKDIR /app

# Copy root and backend package manifests
COPY package*.json ./
COPY backend/package*.json ./backend/

# Install backend production dependencies
RUN npm install --prefix backend --omit=dev

# Copy backend source, database schemas, and ingestion scripts
COPY backend/ ./backend/
COPY database/ ./database/
COPY scripts/ ./scripts/
# The API also serves the site and can fall back to the shipped dataset
COPY frontend/ ./frontend/

EXPOSE 3000

ENV NODE_ENV=production
ENV PORT=3000

CMD ["node", "backend/server.js"]
