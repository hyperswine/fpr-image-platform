# fpr-image-platform

Origin server, `std/live` gallery/viewer, and CLI tools for `image.cswine.cloud`, written in FP-RISC.

## Architecture

- **Data plane (`/o/<hash>`)**: immutable, content-addressed SHA-256 object store (`<root>/objects/<h[0..2]>/<h>`), streamed in 64 KiB chunks with `ETag`, `Cache-Control: public, max-age=31536000, immutable`, and CORS headers.
- **Control plane (`control.log`)**: append-only NDJSON log of Ed25519-signed `ip/record/v1` records (`Register`, `Publish`, `Revise`, `PublishAlbum`, `Tombstone`). Catalogue views (gallery, albums, tags, `/i/<id>` pointers) are rebuilt deterministically from the log.
- **Web UI (`std/live` + `std/ui` + `std/media`)**: single-port routed server (`serveRoutedStatus`) serving `/`, `/i/<id>`, `/i/<id>/v/<rev>`, `/a/<album-id>`, `/tag/<tag>`, `/@<handle>`, plus direct media endpoints `/f/<id>.<ext>`, `/t/<id>`, `/o/<hash>`, `/health`, and `/upload/`.

## Build & Test

Using the `fpr` 0.23.0-dev toolchain:

```bash
mkdir -p build
fpr build src/main.fpr -o build/ip
```

Run tests:

```bash
fpr test
```

## CLI Usage

```bash
build/ip keygen --out=operator.key
build/ip publish --root=data --key=operator.key --title="Sunset" --tags=sky,photo photo.png
build/ip serve --root=data --host=127.0.0.1 --port=8080
build/ip verify --root=data
build/ip tombstone --root=data --key=operator.key <id>
build/ip sweep --root=data
```
