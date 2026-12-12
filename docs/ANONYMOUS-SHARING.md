# Anonymous image sharing

Intent, 12 December 2026. The scope and limits are open.

Someone explaining a bug should be able to paste a screenshot, copy a link
and get back to the conversation without choosing a handle. Show who can
open the link and when it expires before the upload starts. Let the sender
delete it from the same browser afterwards.

## What anonymous means

No account or public attribution is required. Anyone with the link can
view, save and forward the image. The service still sees network requests.
Keep guest images out of profiles, galleries, catalogue exports, search and
OCR. Sharing should never silently become public listing, even if the
sender later registers.

## What would need to change

- **Ownership.** Reuse the browser signing flow in `src/uploader.fpr`.
  Let a guest authorise a specific batch without a registration record.
  Preserve the signed hash checks in `src/upload_policy.fpr`. A viewing
  link must never grant deletion rights. Explain what clearing browser
  storage does to ownership.
- **Image handling.** Validate each variant on the server, including
  format, decoded dimensions and metadata. Reserve space before accepting
  bytes, counting thumbnails, previews, full images and unfinished batches.
  Limit aggregate usage across fresh browser keys.
- **Expiry.** Give each share an unguessable ID. Check that it is active
  on every route serving its images. The immutable `/o/<hash>` route in
  `src/http_handlers.fpr` would otherwise let a saved URL outlive the share.
  Stop serving expired or removed shares first, then reclaim only bytes
  that no other live record needs.
- **Operations.** Provide reporting, operator removal and a way to pause
  guest uploads while keeping existing links and account uploads working.

## Open decisions

- Start with one pasted image, or include batch albums? If one image is
  removed, what should recipients of an album link see?
- Is a week a useful default? Should senders choose a shorter lifetime,
  extend it or explicitly claim an image after registration?
- Is same-browser deletion enough, or should there be a separate recovery
  link? Should the browser use a fresh signing key per share?
- Should guests get direct image and Markdown embedding links? What
  download budget and cache lifetime would make removal effective?

## First private trial

Paste a screenshot in a fresh browser and open the link in another one.
Check that only the sender can delete it. After deletion and separately
after expiry, retry every saved variant URL. Repeat with identical bytes
in a second live share and verify that it still works. Build on the
[Milestone 6 checks](MILESTONE-6.md) for interrupted uploads and quotas.
