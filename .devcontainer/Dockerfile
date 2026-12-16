FROM quay.io/ukhomeofficedigital/hof-nodejs:24.24.0_2-alpine@sha256:6148abab5f4f6b4233d9256c4916b5fb4cd59fb0474fcf740338833813e139d0

USER root

# Upgrade all installed packages
RUN apk upgrade --no-cache

# Setup nodejs group & nodejs user
RUN addgroup --system nodejs --gid 998 && \
    adduser --system nodejs --uid 999 --home /app/ && \
    chown -R 999:998 /app/

USER 999

WORKDIR /app
