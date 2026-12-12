#!/bin/sh
set -e

node --disable-warning=ExperimentalWarning scripts/backup-db.mjs
./node_modules/.bin/tsx scripts/migrate.ts

exec node server.js
