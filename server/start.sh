#!/bin/sh
set -eu
cd /site/app
umask 077
exec node server.cjs >> /site/logs/backend.log 2>&1
