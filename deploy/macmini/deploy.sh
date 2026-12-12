#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$DIR/../.." && pwd)"
source "$DIR/state.env"

FPR_BIN="${FPR_BIN:-/Users/jasonqin/Documents/GitHub/fprisc/dist-newstyle/build/aarch64-osx/ghc-9.8.2/fp-risc-0.22.0/x/fpr/build/fpr/fpr}"
FPR_HOME="${FPR_HOME:-/Users/jasonqin/Documents/GitHub/fprisc}"

echo "==> Building arm64 native binary build/ip"
mkdir -p "$REPO/build"
(cd "$REPO" && FPR_HOME="$FPR_HOME" "$FPR_BIN" build src/main.fpr -o build/ip)

echo "==> Preparing ~/image on $MINI"
ssh "$MINI" "mkdir -p '$MINI_HOME/image/data' '$MINI_HOME/image/backups' '$MINI_HOME/Library/LaunchAgents' && touch '$MINI_HOME/image/keys.txt'"

echo "==> Backing up control.log on $MINI (keeping newest 30)"
ssh "$MINI" "if [ -f '$MINI_HOME/image/data/control.log' ]; then cp '$MINI_HOME/image/data/control.log' '$MINI_HOME/image/backups/control-\$(date +%Y%m%d-%H%M%S).log' && ls -1t '$MINI_HOME/image/backups'/control-*.log | tail -n +31 | xargs -r rm -f; fi"

echo "==> Uploading binary and launchd agents to $MINI"
scp "$REPO/build/ip" "$MINI:$MINI_HOME/image/ip.new"
ssh "$MINI" "mv '$MINI_HOME/image/ip.new' '$MINI_HOME/image/ip' && chmod +x '$MINI_HOME/image/ip'"

for tpl in cloud.cswine.image.plist cloud.cswine.image-ocr.plist; do
  sed -e "s|@HOME@|$MINI_HOME|g" -e "s|@ADDRESS@|$ADDRESS|g" -e "s|@PORT@|$PORT|g" "$DIR/$tpl" \
    | ssh "$MINI" "cat > '$MINI_HOME/Library/LaunchAgents/$tpl'"
done

echo "==> Restarting launchd agents on $MINI"
ssh "$MINI" "UID_NUM=\$(id -u)
  launchctl bootout gui/\$UID_NUM/cloud.cswine.image 2>/dev/null || true
  launchctl bootstrap gui/\$UID_NUM '$MINI_HOME/Library/LaunchAgents/cloud.cswine.image.plist'
  launchctl kickstart -k gui/\$UID_NUM/cloud.cswine.image
  launchctl bootout gui/\$UID_NUM/cloud.cswine.image-ocr 2>/dev/null || true
  launchctl bootstrap gui/\$UID_NUM '$MINI_HOME/Library/LaunchAgents/cloud.cswine.image-ocr.plist'"

echo "==> Verifying health over Tailscale ($ADDRESS:$PORT)"
sleep 1
curl -fsS "http://$ADDRESS:$PORT/health"
echo "==> Done."
