# fpr-image-platform

Origin server, `std/live` gallery/viewer, and CLI tools for `image.cswine.cloud`, written in FP-RISC.

## Architecture

- **Data plane (`/o/<hash>`)**: immutable, content-addressed SHA-256 object store (`<root>/objects/<h[0..2]>/<h>`), streamed in 64 KiB chunks with `ETag`, `Cache-Control: public, max-age=31536000, immutable`, and CORS headers.
- **Control plane (`control.log`)**: append-only NDJSON log of Ed25519-signed `ip/record/v1` records (`Register`, `Grant`, `Publish`, `Revise`, `PublishAlbum`, `Tombstone`). Catalogue views (gallery, albums, tags, `/i/<id>` pointers, `/catalogue.json`) are rebuilt deterministically from the log.
- **Web UI (`std/live` + `std/ui` + `std/media` + `std/signkey`)**: single-port routed server (`serveRoutedStatus`) serving `/`, `/search`, `/i/<id>`, `/i/<id>/v/<rev>`, `/a/<album-id>`, `/tag/<tag>`, `/@<handle>`, plus direct media endpoints `/f/<id>.<ext>`, `/t/<id>`, `/o/<hash>`, `/catalogue.json`, `/health`, `/register/begin`, `/register/finish`, and `/upload/`.
- **Browser upload, signing & copy-link (`src/uploader.fpr`, `src/clipboard.fpr`, `std/signkey`)**: paste a screenshot (`Cmd+V` / `Ctrl+V`), drag-and-drop, or pick one or more files on `/` (multiple files create a batch album); the browser orients, strips EXIF/GPS metadata, generates `thumb`/`preview`/`full` variants, hashes with SHA-256, uploads missing blobs to `/upload/`, signs records with an IndexedDB Ed25519 key (`std/signkey`), and navigates straight to `/i/<id>` or `/a/<id>` with one-click Copy Link / Image URL / Markdown / HTML buttons and signed browser Tombstoning (`410 Gone`).
- **Interactive image viewer (`src/viewer.fpr`)**: owned pan/zoom stage (`G.own` + `std/javascript`) with fit-to-window (`0`), 1:1 actual pixels (`1`), pointer-centred wheel zoom, drag pan, `+`/`-` zoom, `/` search focus, `ArrowLeft`/`ArrowRight` navigation, Light/Dark/Checkerboard backdrops, nearest-neighbour (`pixelated`) toggle, live pixel/cursor readout, shareable detail links (`/i/<id>/v/<rev>?x=<px>&y=<px>&zoom=<factor>`), and revision comparison slider (`/i/<id>/v/<rev>?compare=<otherRev>`).

## Build & Test

Using the `fpr` 0.23.0-dev toolchain:

```bash
mkdir -p build
fpr build src/main.fpr -o build/ip
```

Run tests:

```bash
fpr test
node tests/readiness.cjs build/ip
```

## CLI Usage

For serving, put the operator public keys in `operators.txt`, one lowercase 64-digit hex value per line. The server refuses missing or empty lists. Browser clients now sign a batch of up to 60 variant hashes with a 10-minute lifetime. Reload any open tabs when upgrading. Third-party upload clients must send the Ed25519 signature of `fpr-signkey/v1\nip/upload/v1\n` followed by the exact session string in the `X-Upload-Signature` header as hex for each PUT. See [Milestone 6](docs/MILESTONE-6.md).

```bash
build/ip keygen --out=operator.key
build/ip register --root=data --key=operator.key --handle=jason
build/ip grant --root=data --key=operator.key --pubkey=<hex> --role=trusted
build/ip publish --root=data --key=operator.key --title="Sunset" --tags=sky,photo photo.png
build/ip revise --root=data --key=operator.key --title="Sunset v2" <id> photo-v2.png
build/ip ocr-index --root=data
build/ip search --root=data tag:sky type:png
build/ip search --root=data 'text:"NE555"'
build/ip backup --root=data --out=backup.tar.gz
build/ip serve --root=data --host=127.0.0.1 --port=8080 --keys=operators.txt
build/ip verify --root=data
build/ip tombstone --root=data --key=operator.key <id>
build/ip sweep --root=data
```

## Deployment (Mac M1 Mini + Linode)

See `deploy/macmini/README.md` for running `ip` on `jq@jqs-mac-mini-1` (`100.107.153.43:6721`) via `launchd` behind nginx on `localhost-0` (`image.cswine.cloud`).
