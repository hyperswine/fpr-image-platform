# Image platform on the Mac M1 mini (`jq@jqs-mac-mini-1`), public at `image.cswine.cloud`

`src/main.fpr` compiles to a native macOS arm64 binary (`build/ip`) that runs on
the Mac M1 mini (`user jq`) as a `launchd` agent bound to its Tailscale address
(`100.107.153.43:6721`). The Linode (`localhost-0`) terminates TLS via Let's
Encrypt and proxies to it over Tailscale, matching `inv.cswine.cloud`.

```text
browser / CLI ──https/wss──▶ nginx on localhost-0 (Linode) ──tailscale──▶ jq@jqs-mac-mini-1 100.107.153.43:6721
                             image.cswine.cloud, Let's Encrypt            ~/image/ip serve --root="$HOME/image/data"
                                                                          ~/image/ip ocr-index (every 5 min via launchd)
```

## Files

- `state.env` — Mac mini SSH target (`jq@jqs-mac-mini-1`), Tailscale address/port (`100.107.153.43:6721`), Linode target, and domain.
- `deploy.sh` — builds `build/ip`, stops the agents, archives the data directory and verifies an isolated restore, copies binary & plists to `~/image`, restarts `cloud.cswine.image` and `cloud.cswine.image-ocr`, and probes `/health`.
- `cloud.cswine.image.plist` — main origin server launchd agent (`ip serve`).
- `cloud.cswine.image-ocr.plist` — isolated out-of-process OCR worker launchd agent (`ip ocr-index`, runs every 300 s; requires `brew install tesseract` on the Mac mini).
- `nginx-image.conf` — Linode nginx site config (`/etc/nginx/sites-available/image.cswine.cloud`) with `client_max_body_size 30m`, WebSocket upgrade headers for `std/live`, and `/o/` proxying.

## First-time setup

1. On the Mac mini (`ssh jq@jqs-mac-mini-1`):
   - Create `~/image` and add your operator Ed25519 public key hex (from `ip keygen`) to `~/image/keys.txt` (one 64-hex pubkey per line).
   - Install Tesseract for async OCR: `brew install tesseract`.
2. From this machine:
   ```bash
   chmod +x deploy/macmini/deploy.sh
   ./deploy/macmini/deploy.sh
   ```
3. On the Linode (`root@localhost-0`):
   - After private acceptance, issue the certificate for `image.cswine.cloud` first. Install `nginx-image.conf` in `/etc/nginx/sites-available/image.cswine.cloud`, symlink it into `sites-enabled/`, run `nginx -t`, then reload nginx. Match the renewal webroot to `/var/www/image-acme`.

## Backups & maintenance on the Mac mini

```bash
# Stop writers first. Create a tarball backup of control.log + objects/ + ocr-index.jsonl
~/image/ip backup --root="$HOME/image/data" --keys="$HOME/image/keys.txt" --out="$HOME/image/backups"/image-$(date +%Y%m%d).tar.gz

# Verify object hashes and Ed25519 control log signatures
~/image/ip verify --root="$HOME/image/data" --keys="$HOME/image/keys.txt"

# Reclaim unreferenced tombstoned blobs
~/image/ip sweep --root="$HOME/image/data" --keys="$HOME/image/keys.txt" --dry-run
```


Each release keeps its previous executable and agents under `~/image/releases/<release>/previous`. Activation rolls back those files if bootstrap or health checks fail. Keep the backup archive until the replacement is verified. Archives are not automatically pruned.

After an interrupted write, stop all writers, check `ip verify` and inspect the last record before removing a stale `data/.writer`. An interrupted deployment may also leave `~/image/.deploying`. Confirm no activation is running before clearing it. Run sweep only while the service and other writers are stopped.
