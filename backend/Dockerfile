# VSSTOVS API — Node.js + Express
FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=4000 \
    UPLOAD_DIR=/app/uploads \
    TZ=Asia/Kolkata

WORKDIR /app

# Dependencies first, so code changes don't reinstall them.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .

# Candidate photos live on a volume mounted here; the app runs unprivileged.
RUN mkdir -p /app/uploads && chown -R node:node /app/uploads
USER node

EXPOSE 4000

# Liveness only (does not depend on MySQL); readiness is /readyz.
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
