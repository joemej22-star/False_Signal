FROM node:24-bookworm-slim
WORKDIR /srv/game
COPY package.json package-lock.json ./
COPY scripts/install.js ./scripts/install.js
RUN npm run install -- --omit=dev --no-audit --no-fund
COPY --chown=node:node public ./public
COPY --chown=node:node src ./src
COPY --chown=node:node server.js ./
USER node
ENV PORT=3000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=4s --retries=3 CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","server.js"]
