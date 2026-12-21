#!/bin/sh
set -eu

BIN_DIR="$HOME/.local/bin"
CONFIG_DIR="$HOME/.config/piga-track"
APPS_DIR="$HOME/.local/share/applications"

mkdir -p "$BIN_DIR" "$CONFIG_DIR" "$APPS_DIR"

echo "Installing executable..."
install -m 755 dist/scraper "$BIN_DIR/piga-scraper"

echo "Creating configuration..."
if [ ! -f "$CONFIG_DIR/scraper.env" ]; then
    install -m 600 /dev/stdin "$CONFIG_DIR/scraper.env" <<EOF
SUPABASE_URL=
SCRAPER_API_SECRET=
MAX_DAYS=7
EOF
else
    chmod 600 "$CONFIG_DIR/scraper.env"
fi

echo "Registering KDE application..."
cat > "$APPS_DIR/piga-scraper.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Piga Scraper
Comment=Sync MAX transactions
Exec="$BIN_DIR/piga-scraper" --desktop
Icon=wallet
Terminal=true
Categories=Office;Finance;
EOF

echo "Installation complete."
echo "Configuration: $CONFIG_DIR/scraper.env"
