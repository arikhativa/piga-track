#!/bin/sh
set -eu

HOST="yoav@debian.local"

echo "Compiling scraper..."
pnpm run compile

echo "Uploading binary..."
scp dist/scraper "$HOST:piga-scraper/scraper.new"

echo "Installing and restarting..."
ssh "$HOST" '
    set -eu
    cd "$HOME/piga-scraper"
    chmod 700 scraper.new
    mv -f scraper.new scraper
    systemctl --user restart piga-scraper.service
    systemctl --user is-active piga-scraper.service
# '

echo "Published successfully."
