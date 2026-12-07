# 6.3: production image (next build + next start). NEXT_PUBLIC_API_URL is baked in at build time.
FROM node:22-bookworm-slim
WORKDIR /app/frontend
ARG NEXT_PUBLIC_API_URL=http://localhost:8000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_TELEMETRY_DISABLED=1
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend ./
COPY contracts /app/contracts
# next/font downloads the Arabic fonts here, so this step needs internet once.
RUN npm run build
EXPOSE 3000
CMD ["sh","-c","npx next start --hostname 0.0.0.0 --port ${PORT:-3000}"]
