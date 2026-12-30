# fpr-image-platform

Origin server, `std/live` gallery/viewer, and CLI tools for `image.cswine.cloud`, written in FP-RISC.

## Architecture

- **Data plane (`/o/<hash>`)**: immutable, content-addressed SHA-256 object store (`<root>/objects/<h[0..2]>/<h>`), streamed in 64 KiB chunks with `ETag`, `Cache-Control: public, max-age=31536000, immutable`, and CORS headers.
- **Control plane (`control.log`)**: append-only NDJSON log of Ed25519-signed `ip/record/v1` records (`Register`, `Grant`, `Publish`, `Revise`, `PublishAlbum`, `Tombstone`). Catalogue views (gallery, albums, tags, `/i/<id>` pointers, `/catalogue.json`) are rebuilt deterministically from the log.
- **Web UI (`std/live` + `std/ui` + `std/media` + `std/signkey`)**: single-port routed server (`serveRoutedStatus`) serving `/`, `/search`, `/i/<id>`, `/i/<id>/v/<rev>`, `/a/<album-id>`, `/tag/<tag>`, `/@<handle>`, plus direct media endpoints `/f/<id>.<ext>`, `/t/<id>`, `/o/<hash>`, `/catalogue.json`, `/health`, `/register/begin`, `/register/finish`, and `/upload/`.
- **Browser upload, signing & copy-link (`src/uploader.fpr`, `src/clipboard.fpr`, `std/signkey`)**: paste a screenshot (`Cmd+V` / `Ctrl+V`), drag-and-drop, or pick one or more files on `/` (multiple files create a batch album); the browser applies orientation, generates `thumb`/`preview`/`full` variants, hashes with SHA-256, uploads missing blobs to `/upload/`, signs records with an IndexedDB Ed25519 key (`std/signkey`), and navigates straight to `/i/<id>` or `/a/<id>` with one-click Copy Link / Image URL / Markdown / HTML buttons and signed browser Tombstoning (`410 Gone`).
- **Interactive image viewer (`src/viewer.fpr`)**: owned pan/zoom stage (`G.own` + `std/javascript`) with fit-to-window (`0`), 1:1 actual pixels (`1`), pointer-centred wheel zoom, drag pan, `+`/`-` zoom, `/` search focus, `ArrowLeft`/`ArrowRight` navigation, Light/Dark/Checkerboard backdrops, nearest-neighbour (`pixelated`) toggle, live pixel/cursor readout, shareable detail links (`/i/<id>/v/<rev>?x=<px>&y=<px>&zoom=<factor>`), and revision comparison slider (`/i/<id>/v/<rev>?compare=<otherRev>`).

## Loading feedback

The Diagnostics button adds elapsed wait times to navigation and image
placeholders in this session. The browser handles image completion, cache
hits and failures separately from the page update. Navigation reuses the
verified catalogue only while the signed log and site listing file have
identical contents. Writers still verify from disk under the writer lock.

## Mobile photo uploads

The browser renders oriented images before uploading. Canvas encoders can still insert EXIF, so the browser sends `X-Image-Normalize: exif-v1` on each variant PUT. The signed batch covers the transmitted bytes. The server removes JPEG APP1 Exif segments, PNG eXIf chunks and WebP EXIF chunks and flags before validating and storing the result. No pixel re-encoding is needed on the server. The browser uses the returned hash and size for every matching variant before signing the publication. Clients without this header retain strict matching and must send EXIF-free bytes. This operation targets EXIF, not arbitrary embedded text or XMP.

## Upload visibility

New browser sessions default to Public for registered accounts. Choose Unlisted before picking, pasting or dropping files to keep them out of the gallery and search. Anyone with a link can still view an unlisted item. Probation limits both choices to 20 images and 100 MiB. Albums group images without consuming another slot.

Use **My unlisted uploads** in the original browser to find an album. The owner can publish it and its images together. The server commits the signed changes in one write after all signatures arrive.

For an owner-approved publication without access to the original browser, the site administrator can maintain `<root>/public-listings.sha256`. Each line is the lowercase SHA-256 of one exact signed control log line, excluding the newline. Approve each image and the album separately. This local file is trusted server policy and must stay outside web write access. It changes listing during replay after signature verification, preserving authorship and the original log. Later revisions use their own visibility. Include this file in backups. Removing a listing cannot recall copies already shared.

## Build & Test

Using the `fpr` 0.24.0 toolchain:

```bash
mkdir -p build
fpr build src/main.fpr -o build/ip
```

Run tests:

```bash
fpr test
node tests/readiness.cjs build/ip
```

For the browser smoke test, use a running gallery with a public album and Playwright Chromium installed. Run `node tests/loading.cjs http://127.0.0.1:6721` with your gallery URL. The test delays screen and image responses independently, simulates a broken preview and checks reduced motion and Back navigation.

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

## Scripting

Scripts around this project (build, test, release and other tooling) are written in [Sol](https://github.com/hyperswine/fprisc), the scripting language of the FP-RISC toolchain, and run with `sol script.sol`. Write new scripts in Sol only: no new Bash or Python scripts. Bash and Python scripts already here stay until they are ported. This is about tooling scripts, not programs written in those languages.
