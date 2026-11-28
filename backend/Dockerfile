# HuntYourTrack - Modular Backend API Image
FROM node:20-alpine

WORKDIR /app

# Copy root package.json if present
COPY package*.json ./

# Install production dependencies
RUN npm ci --only=production || npm install --production

# Copy backend source and database seed files
COPY backend/ ./backend/
COPY database/ ./database/
COPY scripts/ ./scripts/

# Expose backend port
EXPOSE 3000

ENV NODE_ENV=production
ENV PORT=3000

CMD ["node", "backend/server.js"]
