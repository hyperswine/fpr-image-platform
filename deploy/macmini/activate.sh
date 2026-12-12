#!/usr/bin/env bash
# Invoked on the mini. The previous binary and agent definitions stay in the release.
set -euo pipefail
umask 077
stage=$1
address=$2
port=$3
cd "$HOME/image"
agents="$HOME/Library/LaunchAgents"
domain="gui/$(id -u)"
jobs=(cloud.cswine.image cloud.cswine.image-ocr)
mkdir .deploying || { echo "Another deployment is active" >&2; exit 1; }
trap 'rmdir .deploying' EXIT
mkdir "$stage/previous"
for job in "${jobs[@]}"; do
  plutil -lint "$stage/$job.plist"
  if [[ -f "$agents/$job.plist" ]]; then
    cp -p "$agents/$job.plist" "$stage/previous/"
  fi
  if launchctl print "$domain/$job" >/dev/null 2>&1; then
    test -f "$stage/previous/$job.plist"
    touch "$stage/previous/$job.loaded"
  fi
done
if [[ -f ip ]]; then cp -p ip "$stage/previous/"; fi
stop_jobs() {
  for job in "${jobs[@]}"; do
    if launchctl print "$domain/$job" >/dev/null 2>&1; then
      launchctl bootout "$domain/$job"
    fi
  done
}
rollback() {
  trap - ERR INT TERM
  echo "Activation failed. Restoring previous release." >&2
  stop_jobs
  for file in ip cloud.cswine.image.plist cloud.cswine.image-ocr.plist; do
    target="$agents/$file"
    if [[ $file == ip ]]; then target=ip; fi
    if [[ -f "$stage/previous/$file" ]]; then
      cp -p "$stage/previous/$file" "$target.restore"
      mv -f "$target.restore" "$target"
    elif [[ -f "$target" ]]; then
      mv "$target" "$stage/$file.failed"
    fi
  done
  for job in "${jobs[@]}"; do
    if [[ -f "$stage/previous/$job.loaded" ]]; then launchctl bootstrap "$domain" "$agents/$job.plist"; fi
  done
  exit 1
}
"$stage/ip" verify --root=data --keys=keys.txt
trap rollback ERR INT TERM
stop_jobs
test ! -e data/.writer
archive="backups/$(basename "$stage").tar.gz"
"$stage/ip" backup --root=data --keys=keys.txt --out="$archive"
restore=$(mktemp -d "$stage/restore.XXXXXXXX")
tar -xzf "$archive" -C "$restore"
"$stage/ip" verify --root="$restore" --keys=keys.txt
# Only discard the isolated verification copy. Keep the full archive.
rm -rf "${restore:?}"
install -m 700 "$stage/ip" ip.new
mv -f ip.new ip
for job in "${jobs[@]}"; do
  install -m 600 "$stage/$job.plist" "$agents/$job.plist"
  launchctl bootstrap "$domain" "$agents/$job.plist"
done
for attempt in {1..15}; do
  if curl -fsS --max-time 2 "http://$address:$port/health" | grep -qx ok; then
    trap - ERR INT TERM
    echo "Healthy. Backup: $archive"
    exit 0
  fi
  sleep 1
done
rollback
