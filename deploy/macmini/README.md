# Image platform on the Mac M1 mini (`jq@jqs-mac-mini-1`), public at `image.cswine.cloud`

`src/main.fpr` compiles to a native macOS arm64 binary (`build/ip`) that runs on
the Mac M1 mini (`user jq`) as a `launchd` agent bound to its Tailscale address
(`100.107.153.43:6721`). The Linode (`localhost-0`) terminates TLS via Let's
Encrypt and proxies to it over Tailscale, matching `inv.cswine.cloud`.

```text
browser / CLI ──https/wss──▶ nginx on localhost-0 (Linode) ──tailscale──▶ jq@jqs-mac-mini-1 100.107.153.43:6721
                             image.cswine.cloud, Let's Encrypt            ~/image/ip serve --root=~/image/data
                                                                          ~/image/ip ocr-index (every 5 min via launchd)
```

## Files

- `state.env` — Mac mini SSH target (`jq@jqs-mac-mini-1`), Tailscale address/port (`100.107.153.43:6721`), Linode target, and domain.
- `deploy.sh` — builds `build/ip`, backs up `control.log` (retaining newest 30), copies binary & plists to `~/image`, restarts `cloud.cswine.image` and `cloud.cswine.image-ocr`, and probes `/health`.
- `cloud.cswine.image.plist` — main origin server launchd agent (`ip serve`).
- `cloud.cswine.image-ocr.plist` — isolated out-of-process OCR worker launchd agent (`ip ocr-index`, runs every 300 s; requires `brew install tesseract` on the Mac mini).
- `nginx-image.conf` — Linode nginx site config (`/etc/nginx/sites-available/image.cswine.cloud`) with `client_max_body_size 30m`, WebSocket upgrade headers for `std/live`, and `/o/` proxying.

## First-time setup

1. On the Mac mini (`ssh jq@jqs-mac-mini-1`):
   - Add your operator Ed25519 public key hex (from `ip keygen`) to `~/image/keys.txt` (one 64-hex pubkey per line).
   - Optionally install Tesseract for async OCR: `brew install tesseract`.
2. From this machine:
   ```bash
   chmod +x deploy/macmini/deploy.sh
   ./deploy/macmini/deploy.sh
   ```
3. On the Linode (`root@localhost-0`):
   - Copy `nginx-image.conf` to `/etc/nginx/sites-available/image.cswine.cloud`, symlink into `sites-enabled/`, issue the Let's Encrypt cert for `image.cswine.cloud`, and reload nginx.

## Backups & maintenance on the Mac mini

```bash
# Full verified tarball backup of control.log + objects/ + ocr-index.jsonl
~/image/ip backup --root=~/image/data --out=~/image/backups/image-$(date +%Y%m%d).tar.gz

# Verify object hashes and Ed25519 control log signatures
~/image/ip verify --root=~/image/data --keys=~/image/keys.txt

# Reclaim unreferenced tombstoned blobs
~/image/ip sweep --root=~/image/data --keys=~/image/keys.txt --dry-run
```
