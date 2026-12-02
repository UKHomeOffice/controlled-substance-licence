FROM quay.io/ukhomeofficedigital/hof-nodejs:24.22.3_4-alpine@sha256:b4433a6ba8e9f6bd9031ce444cc8188cedd0e43c5908d9488b6b9960b19160b6

USER root

# Upgrade all installed packages
RUN apk upgrade --no-cache

# Setup nodejs group & nodejs user
RUN addgroup --system nodejs --gid 998 && \
    adduser --system nodejs --uid 999 --home /app/ && \
    chown -R 999:998 /app/

USER 999

WORKDIR /app
