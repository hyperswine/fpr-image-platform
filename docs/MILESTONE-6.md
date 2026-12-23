# Milestone 6 — Production readiness for image.cswine.cloud

The release candidate must protect the Mac mini's storage, preserve a replayable catalogue under concurrent writes, and recover from a failed rollout. Public launch requires a separate decision after private staging.

## Release criteria

1. **Operator policy.** Reject missing, empty and malformed operator lists before serving. Require explicit configuration on the mini. Verify startup refusal and a successful configured start.
2. **Upload authorization.** Require signed authority for the exact image bytes before storage. Enforce account status, size limits and probation quotas. Test refusal, valid single and batch uploads, retries and expiry. Keep the normal browser flow usable.
3. **Catalogue consistency.** Serialize replay, validation and durable append across HTTP, live sessions and CLI writers. Race conflicting updates, then verify the resulting log and check interrupted writes.
4. **Recovery.** Back up the complete store, verify the restored catalogue with the production operator policy and check referenced objects. Rehearse rollback with a failed candidate while preserving the previous binary and launch configuration.
5. **Private staging.** Build with the project toolchain. Validate the launch agents, OCR dependency and reverse proxy configuration. Exercise upload, search, OCR, image retrieval, revision and tombstone through a private browser session. Verify TLS and WebSocket forwarding before opening public traffic.

Record test results and outstanding work here. A responding health endpoint alone does not establish readiness.

## Local implementation and evidence, 12 December 2026

The native build uses FP-RISC 0.24.0. Run `fpr test`, then `fpr build src/main.fpr -o build/ip` and `node tests/readiness.cjs build/ip`. The Node check uses an isolated directory and a loopback listener.

- Startup refused a missing, empty, comment-only or malformed operator list. A configured server returned a healthy response.
- The browser requests a ten-minute batch and signs its exact hash list through the existing signing service. The storage handler verifies the signature, current account permissions and hash membership. Probation storage accounting includes unfinished writes. The tests cover expiry, tampering, a changed account policy, an unsigned PUT, a signed retry, byte-for-byte retrieval and unlisted publication.
- Concurrent signed registrations for one handle produced one accepted record. Writers take an exclusive file lock and atomically replace the log after validation. Contention returns an error for retry. The whole-log rewrite trades throughput for atomic visibility. Measure it before increasing catalogue size.
- A full archive restored into a temporary directory passed verification. Removing a referenced object from that copy caused verification to fail. A separate rehearsal with simulated launchd and an unhealthy candidate restored both agents and the previous executable.

## Remaining release gates

- Exercise the actual browser signing flow with a single image and a multi-image album. Check interrupted signing, quota boundaries, multiple accounts and cleanup of abandoned uploads. Review registration rate limits and consistent proof-of-work enforcement across entry points.
- Test process termination during a write and document the measured recovery time. Verify the offline backup procedure against a representative catalogue.
- Provision operator configuration and Tesseract on the mini. Stage privately, exercise real launchd rollback, and check OCR against an actual image. Validate the nginx template on Linode and verify HTTPS and WebSocket routing before launch.

## Private loopback staging, 12 December 2026

Safari registered a probation account. Its first PNG upload exposed an eXIf chunk in the canvas output. After removing whole eXIf chunks before hashing, the same file opened in the viewer. A second upload created an album containing two PNGs. The unlisted submissions stayed out of the public gallery.

Tesseract indexed one synthetic public test entry. Safari returned the expected OCR snippet and highlight link for `text:orange`. The local store verified six objects and six signed records. The six FP-RISC suites and the loopback readiness test passed on the updated build. Mac mini staging, nginx and public TLS remain pending.
