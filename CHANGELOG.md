# Changelog

## Unreleased

## 2.1.0

### Added

- Manifest skip checks for translate, classfully, rasterize, ffmpeg, and metadata on Node and browser. Unchanged listings skip Yap; JSON translate can skip per language, and matrix translate skips as a whole job.

## 2.0.0

### Changed

- Package is ESM-only (`"type": "module"`). The public Node API is `import`, and CommonJS `require()` is no longer supported.
- `@makefully/dutifully/browser` loads ESM source (`src/browser.js`) with named exports. The CJS browser bundle (`dist/browser.mjs`) is gone.
- Node skip checks are manifest-only for voice-over, images, transcription, and lipsync. Client embed reads and writes are removed.
- Dropped `sharp`, `node-id3`, and PNG embed helpers. Cheerfully may still stamp media server-side.

### Notes

- A 1.x tree that has embeds but no manifest may rerun a full list once; later jobs skip from `.cheerfully/manifests/`.

## 1.29.1

### Added

- Offline 1.x characterization tests for hashes, Node skip checks, public API/CLI load, and embed compatibility.
- `npm run test-live` sign-off suite against a Cheerfully server for the Node and browser service surface, including second-run skip.

### Fixed

- Voice-over skip and export checks now treat empty `.mp3` files as missing, so a zero-byte download is regenerated instead of counted as complete.

## 1.29.0

### Added

- ESM browser bundle at `@makefully/dutifully/browser` (`import` → `dist/browser.mjs`; `require` still uses CJS `src/browser.js`).
- Yap `runYap` / browser `cheer()` job results now include `choreId` and `logs` alongside VFS writes.
- Optional `submitHeaders` on `createDutifully({ … })` and per-call `cheer()` / `say()` — merged into the Yap POST only (for hosts that need extra submit headers such as folder retain).

### Changed

- `runYap` return shape is `{ choreId, files, logs }` (was a bare files map). Browser runners updated accordingly.

## 1.28.0

### Added

- Full browser service parity via `createDutifully({ fs }).cheer()` / `.say()` — all Node services and umbrellas (translate, lipsync, images, transcription, metadata, ffmpeg, etc.).
- Browser factory credential defaults (`server`, `accessToken`, `auth`) with per-call overrides.
- Browser `say()` using VFS cache + Web Audio (no `node-web-audio-api`).
- Shared browser kernel: VFS pack helpers, manifest-only image/audio diffs, zip path normalization.

### Changed

- Browser entry API: prefer `.cheer()` over the earlier `.run()` name (VO-only era).

## 1.27.1

### Fixed

- Browser VO: normalize Cheerfully zip paths like `./id.mp3` so VFS writes match expected output keys (fixes false "Voice export missing").
- Browser VO: surface `log.json` errors when expected mp3s are absent from the result zip.

## 1.27.0

### Added

- Manifest-first diffs for Sharp, Packfully, and Stackfully (same dual embed fallback as VO on Node 1.x).
- Configurable manifest location (`manifest` / `manifestPath` / `manifestDir`); default `.cheerfully/manifests/<service>-<jobId|output-slug>.json` so skip metadata stays out of publishable `output/` trees.

## 1.26.0

### Added

- Manifest-first VO diffs via content-hash manifests and browser Yap entry.
- Browser entry `@makefully/dutifully/browser` for voiceover / elevenlabs / polly (injected VFS, fetch + fflate Yap client, manifest-only dirty checks).
- Shared helpers: `manifest`, `voDiff`, `sha256`, fetch Yap client, memory/node fs ports.

### Changed

- Node TTS prefers manifest matches; still OR-falls back to embedded `GenerationHash` when no manifest entry (compat through 1.x). Embed reads are deprecated for removal at the next major.
- Cheerfully may still stamp ID3/XMP for its own use; the browser client never reads embeds.

## 1.25.1

### Added

- Automatic GitHub Releases on `package.json` version bumps (via the Release workflow).

## 1.25.0

### Added

- Document Stackfully layer **buffer ops** vs **composite props** (`recolor`, `tint`, `greyscale`/`grayscale`, resize via `width`/`height`/`fit`, `rotate`) matching Cheerfully 2.3.0’s `LAYER_BUFFER_OPS` registry.

## 1.24.0

### Added

- WebM export format mirror for lipsync / transcription (`webm` beside `mp3`); `.weba` is an accepted alias that preserves the `.weba` filename on embed; read-only `WebM.js` via `music-metadata@^11`.
- TTS jobs send `album` + `generationHashes` for Cheerfully server-side metadata stamping; drop post-download ID3 hash writes for newly generated VO.
- `Metadata` Cheerfully client + `updateAllMetaData` via the `metadata` service (MP3 local ID3 fallback).
- Require Node `>=22` (for `music-metadata` ESM).

## 1.23.1

### Added

- Shared `auth` on jobs and `env-cheerfully.json` `auth.<service>` map (job wins; env fills defaults). Legacy `elevenLabsApiKey` and top-level ElevenLabs `apiKey` still map into `auth.apiKey`.

## 1.23.0

- Provider umbrellas: `translate` (`amazon` default → `amazontranslate`, or `deepl` / `google` / `microsoft`), `lipsync` (`rhubarb` default / `allosaurus`), and `voiceover` (`elevenlabs` default / `polly`) resolve to Cheerfully concrete services before Yap submit.
- Concrete MT parsers: `amazontranslate`, `deepl`, `googletranslate`, `microsofttranslate`.

## 1.22.1

- Allow translate `format: "catalog"` (Cheerfully flat `{lang}.json` app catalogs) alongside existing loc formats.

## 1.22.0

- Select a subset of service listings via optional job `id` and top-level `only` (`cheer -service packfully -only heroes,ui`).

## 1.21.2

- Yap poll uses `/status` then download; while pending, tails `/logs` for live Cheerfully worker output.

## 1.21.1

- Bump `unzip-stream` to ^0.3.2 (fixes zip-slip arbitrary file write, GHSA-6jrj-vc65-c983).

## 1.21.0

- Add `jobExports` mirror for multi-format diff checks in LipSync and Transcription.
- Packfully difference checks honor `exports: null` → all atlas formats.
- Document `exports` string | array | null semantics for lipsync and transcription jobs.


- Add `translate` client for Amazon Translate (Cheerfully script JSON or language-matrix CSV/TSV).
- Support `ignore` for phrases left untranslated.

## 1.19.0

- Authenticate Showfully yap chores with `Authorization: Bearer` and `POST /yap/:service` (token no longer in the URL path).

## 1.18.0

- Store GIF content hashes in a Comment Extension (`CheerfullyHashes:{...}`), lossless.

## 1.17.0

- Store JPEG/WebP/TIFF/AVIF content hashes in embedded XMP (`cheerfully:hashes`) instead of EXIF `ImageDescription`, so they no longer appear as Windows Title/Subject.
- Rename `ExifImage` → `XmpImage`; keep PNG on `tEXt` keywords.
- Reject non-zip Cheerfully responses with a readable preview instead of crashing inside `unzip-stream`.
- Surface chore `errors` as hard failures while polling status.
- Run multi-config services sequentially and catch per-job failures (`for`/`await` instead of fire-and-forget `forEach`).
- Document Sharp `extract` (center cutout) for favicon packs.

## 1.16.0

- Add `classfully` service client for approximating images as CSS class rules.

## 1.15.0

- Skip unchanged Sharp, Packfully, and Stackfully image outputs via embedded per-service metadata hashes (`CheerfullySharpHash`, `CheerfullyPackfullyHash`, `CheerfullyStackfullyHash`).
- Add shared image hash embedders (PNG tEXt, JPEG/WebP/TIFF/AVIF EXIF); unsupported types (e.g. ICO, GIF) always reprocess with a console note.

## 1.14.1

- Upgrade `archiver` so `directory()` works when a modern `glob` is hoisted (fixes `TypeError: glob is not a function`).

## 1.14.0

- Add `sharp` service client for image convert/compress/resize, thumbnails, and favicon packs.
- Add `stackfully` service client for multi-layer image compositing.

## 1.13.1

- Harden `say` / ElevenLabs export when the result zip has no MP3 (clearer error, no unhandled ENOENT from ID3 metadata).

## 1.13.0

- Add `packfully` service client for packing images into texture atlases.

## 1.12.1

- Preserve optional script-line `events` through Transcript for timed marker definitions.

## 1.12.0

- Treat missing `src`/`output` directories as empty instead of failing; create output directories when writing.

## 1.11.0

- Preserve optional script-line `class` through transcription for VTT cue classes, SAMI spans, and JSON caption output.

## 1.10.1

- Publish as `@makefully/dutifully` on npm with trusted publishing support.
