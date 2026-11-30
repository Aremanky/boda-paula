FROM node:22-alpine
WORKDIR /app
COPY package.json server.js ./
COPY public ./public
COPY admin ./admin
COPY privado ./privado
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
ENV PORT=8081 NODE_ENV=production
EXPOSE 8081
CMD ["node", "server.js"]
