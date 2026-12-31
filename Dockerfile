FROM node:26-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 DB_PATH=/data/phataphat.db TZ=Asia/Kolkata
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server ./server
COPY shared ./shared
COPY web ./web
COPY public ./public
COPY tools/admin.js ./tools/admin.js
RUN mkdir -p /data && chown node:node /data
EXPOSE 8080
# A freshly mounted disk belongs to root, so hand it over, then run as an ordinary user.
CMD ["sh", "-c", "chown -R node:node /data && exec setpriv --reuid=node --regid=node --init-groups node server/index.js"]
