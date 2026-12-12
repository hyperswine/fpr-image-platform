#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$DIR/../.." && pwd)"
source "$DIR/state.env"
cd "$REPO"
mkdir -p build
"${FPR_BIN:-fpr}" build src/main.fpr -o build/ip
stage=$(ssh "$MINI" 'set -eu
  umask 077
  test -s "$HOME/image/keys.txt" || { echo "Configure image/keys.txt first" >&2; exit 1; }
  test -x /opt/homebrew/bin/tesseract || test -x /usr/local/bin/tesseract || test -x /usr/bin/tesseract || { echo "Install Tesseract first" >&2; exit 1; }
  mkdir -p "$HOME/image/releases" "$HOME/image/data" "$HOME/image/backups" "$HOME/Library/LaunchAgents"
  mktemp -d "$HOME/image/releases/release.XXXXXXXX"')
scp build/ip "$DIR/activate.sh" "$MINI:$stage/"
for name in cloud.cswine.image.plist cloud.cswine.image-ocr.plist; do
  sed -e "s|@HOME@|$MINI_HOME|g" -e "s|@ADDRESS@|$ADDRESS|g" -e "s|@PORT@|$PORT|g" "$DIR/$name" |
    ssh "$MINI" "cat > '$stage/$name'"
done
ssh "$MINI" "bash '$stage/activate.sh' '$stage' '$ADDRESS' '$PORT'"
curl -fsS --max-time 5 "http://$ADDRESS:$PORT/health"
