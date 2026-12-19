# Dutifully (`@makefully/dutifully`)

Client API for Cheerfully services. Cheerfully makes voice-over easy.

```bash
npm install @makefully/dutifully
```

Requires **Node.js 22+** (for `music-metadata` WebM reads). Dutifully 2.0 is ESM-only: load the Node API with `import`.

To use the API, you will need a root `./env-cheerfully.json` with Showfully Yap credentials and optional per-service auth defaults:

```javascript
{
    "server": "http://server:port",
    "accessToken": "BearerTokenForShowfullyYap",
    "auth": {
        "elevenlabs": { "apiKey": "…" },
        "deepl": { "apiKey": "…", "serverUrl": "https://api-free.deepl.com" },
        "googletranslate": { "apiKey": "…" },
        "microsofttranslate": { "key": "…", "region": "eastus" },
        "amazontranslate": { "config": { } },
        "polly": { "config": { }, "bucket": "…", "root": "…" },
        "transcription": { "config": { }, "bucket": "…", "root": "…" }
    }
}
```

`accessToken` is sent as `Authorization: Bearer …` on yap submit/status/download (Showfully 1.4+). For local Showfully, use the same value as `SHOWFULLY_DEBUG_TOKEN` with `SHOWFULLY_ALLOW_DEBUG_TOKEN=1`.

Job listings may include their own `auth` object (same shapes). Dutifully merges `auth.<service>` from env into each job; **job `auth` wins**. Legacy `elevenLabsApiKey` still maps to `auth.elevenlabs.apiKey`.

## Services

All services can be specified in `cheerfully.json` as described in the following sections. Services can be run as scripts specified in `package.json` as:

```javascript
{
    "scripts": {
        "speech": "cheer -service elevenlabs",
        "lipsync": "cheer -service rhubarb",
        "captions": "cheer -service transcription"
    }
}
```

Alternatively, services can be run from Node by including Dutifully as shown:

```javascript
import cheerfully from '@makefully/dutifully';

await cheerfully({
    service: 'polly'
});
```

### Selecting listings (`id` + `only`)

Each service entry in `cheerfully.json` is an array of jobs (listings). Give any job an optional `id` string (unique within that service) to target it without running the whole array:

```javascript
{
    "packfully": [{
        "id": "heroes",
        "src": "./sprites/heroes/",
        "output": "./atlases/",
        "options": { "prefix": "heroes" }
    }, {
        "id": "ui",
        "src": "./sprites/ui/",
        "output": "./atlases/",
        "options": { "prefix": "ui" }
    }]
}
```

Then run a subset from the CLI or from Node:

```bash
cheer -service packfully -only heroes,ui
```

```javascript
cheerfully({
    service: 'packfully',
    only: ['heroes', 'ui']   // or only: 'heroes,ui'
});
```

Omit `only` to run every listing for that service (unchanged). Jobs without an `id` still run in that case; they cannot be selected when `only` is set. Unknown or duplicate ids fail with a clear error. Per-job difference skipping still applies to whichever listings you select. The `id` field is for client selection; Cheerfully ignores it on the server.

### Manifest diffs (`.cheerfully/manifests/`)

Dutifully records per-output content hashes in JSON manifests **outside** publishable `output/` trees by default, so CDN/game copies of atlases or VO do not pick up internal skip metadata. Unchanged units skip Yap entirely (no chore). Used for **voiceover** (ElevenLabs/Polly), **image** services (Sharp, Packfully, Stackfully), **transcription**, **lipsync**, **translate**, **classfully**, **rasterize**, **ffmpeg**, and **metadata**.

**Default path:** `.cheerfully/manifests/<service>-<jobId|output-slug>.json`  
Example: job `{ "id": "heroes", "output": "./atlases/" }` under packfully → `.cheerfully/manifests/packfully-heroes.json`.

**Overrides** (job wins over top-level):

| Field | Where | Meaning |
|-------|--------|---------|
| `manifest` / `manifestPath` | job | Explicit file path for that listing |
| `manifestDir` | job or `cheerfully.json` root | Directory for auto-named files (default `.cheerfully/manifests`) |

```javascript
{
    "manifestDir": ".cheerfully/manifests",
    "packfully": [{
        "id": "ui",
        "src": "./sprites/ui/",
        "output": "./public/atlases/",
        "manifest": ".cache/packfully-ui.json"
    }]
}
```

Add `.cheerfully/` to `.gitignore` when manifests are local cache only; commit them when CI should skip work without regenerating.

- **Primary signal:** manifest entry hash matches the expected generation / input hash.
- **Node and browser:** manifests are the only client skip signal. Dutifully does not read or write ID3/XMP embeds.
- Cheerfully may still stamp embeds server-side for its own use.
- A 1.x tree that has embeds but no manifest may regenerate a full list on the first 2.0 job; later runs skip from the manifest.

### Browser (`@makefully/dutifully/browser`)

Full Cheerfully client for the browser with the same service surface as Node `cheer` / `cheer.say`. You inject a virtual filesystem (Map, OPFS, IndexedDB wrapper, etc.); Dutifully does not pick storage for you. Requires CORS on your Cheerfully/Showfully origin for browser `fetch` + `Authorization: Bearer`.

`@makefully/dutifully/browser` is ESM source with named exports. Diffs are **manifest-only** (no ID3/XMP reads). Credentials come from the factory and/or each `cheer()` call — there is no `env-cheerfully.json` in the browser.

```javascript
import {
    createDutifully,
    createMemoryFs
} from '@makefully/dutifully/browser';

const fs = createMemoryFs();
const client = createDutifully({
    fs,
    server: 'https://cheerfully.example',
    accessToken: session.showfullyToken,
    auth: { elevenlabs: { apiKey: session.elevenKey } },
    // Optional: extra headers on Yap POST only (e.g. host-specific retain/folder ids)
    submitHeaders: {
        'x-showfully-retain-folder': 'MyFolder'
    },
    elevenlabs: [{ voice: '…' }] // defaults for say()
});

// Parallel to Node: cheer({ service, …jobs })
const [job] = await client.cheer({
    service: 'voiceover',
    voiceover: [{
        id: 'en',
        script: 'scripts/en.json',
        output: 'vo/en/',
        voice: '…',
        provider: 'elevenlabs'
    }]
});
// job.choreId / job.logs when a Yap chore ran; results are also written into `fs`

await client.cheer({ service: 'packfully', packfully: [/* … */] });
await client.cheer({ service: 'lipsync', lipsync: [/* … */] });
await client.say('Build complete'); // Web Audio + VFS cache under .cache/tts/
```

Supported: all Node services and umbrellas (`voiceover`, `lipsync`, `translate`, concrete providers, image chores, `transcription`, `metadata`, `ffmpeg`, etc.). The browser graph does not load `sharp`, `node-id3`, `archiver`, or Node `fs`.

Also exported: `createMemoryFs`, `createFflateZip`, `MANIFEST_FILENAME`, `DEFAULT_MANIFEST_DIR`, `resolveManifestPath`.

### Say (spoken notifications)

`say` generates short spoken phrases through Cheerfully's ElevenLabs service, caches the audio under `.cache/tts/`, and plays it locally via `node-web-audio-api`. Use it from npm scripts instead of wiring ElevenLabs into the consuming project:

```javascript
{
    "scripts": {
        "say": "say",
        "web:release": "… && npm run say the web release is complete"
    }
}
```

Or programmatically:

```javascript
import cheerfully from '@makefully/dutifully';

await cheerfully.say('The build is complete');
```


Voice settings come from the first `elevenlabs` entry in `cheerfully.json` (same as other ElevenLabs chores). Server credentials and optional `auth.elevenlabs` (or legacy `elevenLabsApiKey`) come from `env-cheerfully.json`. Cached files are keyed by voice + text, so repeats play immediately without regenerating.

### ElevenLabs

This text-to-voice service requires a script as input and will download audio VO generated by ElevenLabs. You can set ElevenLabs settings in `cheerfully.json` like so:

```javascript
{
    "elevenlabs": [{
        "script": "./example/script.json",
        "output": "./example/vo/en/",
        "model": "eleven_multilingual_v1",
        "updateAllMetaData": true,
        "voice": "21m00Tcm4TlvDq8ikWAM"
    }]
}
```

You may set a single `voice` value to an ElevenLabs voice id, or an object of speaker name keys mapped to voice ids. The speaker names must match speakers listed in the script. If "default" is provided as a key, this voice id will be used for any scripts not specifying a speaker.

Specifying the `model` is optional: if unspecified, Cheerfully tries to look up the voice id and pick a good model; if lookup fails it falls back to `eleven_multilingual_v2`.

Specifying `updateAllMetaData` is `false` by default. If it's set to `true`, album, title, and unsynchronized lyrics are applied to any present VO files that were not regenerated, via Cheerfully’s `metadata` service (works for `.mp3` and `.webm`; falls back to local ID3 for MP3 if the service is unavailable).

Newly generated VO is tagged on the server (`updateMediaMeta`) using `album` and per-file `generationHashes` from the Dutifully job. WebM is **read-only** on Dutifully (`music-metadata`); all WebM writes go through Cheerfully.

You may include credentials on the job as `auth.apiKey`, or set defaults in `env-cheerfully.json`:

```javascript
{
    "auth": {
        "elevenlabs": {
            "apiKey": "elevenlabsapikeyforyouraccount"
        }
    }
}
```

Legacy `elevenLabsApiKey` at the top level of `env-cheerfully.json` is still accepted.

### Metadata

Tag-only Cheerfully chore (`service: "metadata"`). Upload media plus a `metadata.json` payload of per-file tags (same schema as Cheerfully’s metadata service). Dutifully’s `Metadata` parser mirrors this for `updateAllMetaData` and ad-hoc retags.

Unchanged files skip from the job manifest. After a successful tag chore, skip identity is the current media bytes plus the requested tag payload, so a later identical retag does not submit Yap again.

### FFMPEG

This audio file process accepts ffmpeg commandline arguments to perform operations on an audio file.

```javascript
{
    "ffmpeg": [{
        "options": {"ac": 1},
        "src": "./example/vo/en/",
        "output": "./example/vo/en/"
    }]
}
```

Unchanged outputs skip from the job manifest (source bytes + options). In-place jobs, where `src` and `output` are the same folder, skip from the processed file hashes plus options.

### Rasterize

This Lottie service rasterizes `.json` / `.lottie` sources to GIF (default) or EaselJS sprite sheets.

Unchanged sources skip from the job manifest (source bytes + options). GIF jobs expect `{stem}.gif`; EaselJS jobs expect the spritesheet JSON plus frame PNGs.

### Packfully

This image-to-atlas service packs PNG/JPG/WebP sprites into texture atlases and downloads atlas PNG(s) plus descriptor file(s).

```javascript
{
    "packfully": [{
        "id": "packed",
        "format": "texturepacker",
        "src": "./example/sprites/",
        "output": "./example/atlases/",
        "options": {
            "maxWidth": 2048,
            "maxHeight": 2048,
            "pot": true,
            "smart": true,
            "square": false,
            "padding": 1,
            "extrude": 1,
            "border": 1,
            "allowRotation": false,
            "trim": true,
            "trimThreshold": 0,
            "prefix": "packed",
            "scale": 1
        },
        "files": {
            "hero.png": { "trim": false }
        }
    }]
}
```

Use `exports: ["texturepacker", "createjs"]` (or `format`) to choose one or more atlas descriptors. Supported formats:

* `texturepacker` / `json-hash` / `pixi` / `phaser-hash` — TexturePacker JSON Hash
* `json-array` / `phaser-array` — TexturePacker JSON Array
* `createjs` / `easeljs` — CreateJS SpriteSheet JSON
* `spine` — Spine `.atlas` text
* `css` — CSS sprite classes
* `starling` / `sparrow` — Starling/Sparrow XML
* `unity` — Unity-oriented JSON
* `godot` — Godot atlas JSON

Spacing: `padding` is empty gap beyond `extrude`; `extrude` is edge-pixel bleed into that gap; `border` is margin from the atlas edge.

Up-to-date atlas PNGs are skipped from the job manifest (source bytes + options). Descriptor files (json/css/atlas/xml) are tracked with the same manifest when they are listed outputs.

### Classfully

This image-to-CSS service approximates still images as a CSS class rule (deterministic mutation search scored via headless Chromium screenshots). Every image under `src` is processed; `files` overrides are optional.

```javascript
{
    "classfully": [{
        "src": "./example/classfully/",
        "output": "./example/classfully/out/",
        "options": {
            "maxIterations": 40,
            "minAccuracy": 0.9,
            "maxMutations": 256
        },
        "files": {
            "swatch.png": {
                "className": "swatch",
                "css": "swatch.css"
            }
        }
    }]
}
```

* Omit `seed` to start from the image’s average `background-color`; pass `seed` (declarations or a `.css` file in `src`) to refine existing CSS.
* Output defaults to `{stem}.css` with `.{stem} { … }`; override with `css` / `output` and `className`.
* Unchanged images skip from the job manifest (source bytes + merged options). A `.css` seed file is included in that identity.

### Sharp

This still-image service converts, compresses, resizes, center-crops (`extract`), and can emit multi-size thumbnails or favicon packs (including `.ico`). Every image under `src` is processed; `files` overrides are optional.

```javascript
{
    "sharp": [{
        "src": "./example/images/",
        "output": "./example/out/",
        "options": {
            "format": "webp",
            "quality": 80,
            "resize": { "width": 1920, "fit": "inside", "withoutEnlargement": true }
        },
        "files": {
            "logo.png": {
                "extract": { "width": 1024, "height": 1024 },
                "format": ["ico", "png"],
                "sizes": [16, 32, 48, 64, 128, 256],
                "prefix": "favicon"
            }
        }
    }]
}
```

Unchanged outputs are skipped from the job manifest (`CheerfullySharpHash` input identity). Skip uses file existence plus the manifest hash, including `.ico` and other outputs that never stored embeds.

### Stackfully

This multi-layer compositing service builds sized outputs from ordered image layers. Every image under `src` is available as a layer source; define composites under `outputs`.

Layer objects mix two concerns:

* **Buffer ops** (source transforms, applied in order before placement): `width` / `height` / `fit` (resize), `rotate` (degrees), `tint` (Sharp LAB chroma tint — strong on midtones), `recolor` (RGB multiply colourization for white/grey artwork; alpha preserved — prefer for icons/fills), `greyscale` / `grayscale`. New buffer ops are added on the Cheerfully worker’s `LAYER_BUFFER_OPS` registry.
* **Composite props** (placement / blend): `blend`, `alpha`, `top` / `left` / `right` / `bottom`, `x` / `y`, and `composite: true` for generated sources.

```javascript
{
    "stackfully": [{
        "src": "./example/images/",
        "output": "./example/composites/",
        "options": {
            "format": "png"
        },
        "files": {
            "badge.png": { "composite": true }
        },
        "outputs": {
            "hero.png": {
                "width": 1024,
                "height": 1024,
                "format": "png",
                "layers": [
                    "background.png",
                    {
                        "input": "icon-white.png",
                        "recolor": "#e95646",
                        "alpha": 0.85,
                        "blend": "over",
                        "bottom": 0,
                        "right": 0,
                        "width": 600,
                        "height": 600
                    }
                ]
            }
        }
    }]
}
```

Unchanged composite outputs are skipped from the job manifest (layer source bytes + recipe).

### Polly

This text-to-voice service requires a script as input and will download audio VO generated by Amazon Polly. You can set Polly settings in `cheerfully.json` like so:

```javascript
{
    "polly": [{
        "script": "./example/script.json",
        "output": "./example/vo/en/",
        "language": "en-US",
        "updateAllMetaData": true,
        "voice": "Ivy"
    }]
}
```

You may set a single `voice` value matching an available AMazon Polly voice or this may be an object of key/value pairs with speaker name keys matched to voices. The speaker names must match speakers listed in the script. If "default" is provided as a key, this voice will be used for any scripts not specifying a speaker.

Specifying `updateAllMetaData` is `false` by default. If it's set to `true`, present VO files are retagged via Cheerfully’s `metadata` service (same behavior as ElevenLabs).

### Allosaurus

This audio-to-lip-flap service requires audio as input and will download a mouth cues JSON file delineating mouth shapes for particular timestamps using Allosaurus. You can set Allosaurus settings in `cheerfully.json` like so:

```javascript
{
    "allosaurus": [{
        "options" {
            "compress": true,
            "exportFormat": "json"
        },
        "src": "./example/vo/en/",
        "output": "./example/lipsync/en/"
    }]
}
```

Export formats include those supported by Rhubarb as well as `mp3` / `webm`, which embed lipsync timings into the source audio (ID3 SYLT or WebVTT track).

Set `exportFormat`, `exports`, or omit/`null` for export selection:

* **string** — one format (for example `"json"` or `"mp3"`)
* **array** — multiple formats in one run (for example `"exports": ["json", "mp3"]`)
* **`null` / omit** — all supported formats (difference checks require every format to be current)

MP3 export does **not** include `mouthCues.json` unless `json` is also requested.

For exporting to JSON, you can set `compress` to `true` for the format to use JSON arrays similar to Rhubarb's shorter `tsv` format.

```javascript
{
    "rhubarb": [{
        "exports": ["json", "mp3"],
        "options": {
            "compress": true
        },
        "src": "./example/vo/en/",
        "output": "./example/lipsync/en/"
    }]
}
```

### Rhubarb

This audio-to-lip-flap service requires audio as input and will download a mouth cues JSON file delineating mouth shapes for particular timestamps using Rhubarb Lip-Sync. You can set Rhubarb settings in `cheerfully.json` like so:

```javascript
{
    "rhubarb": [{
        "options" {
            "compress": true,
            "exportFormat": "json"
        },
        "src": "./example/vo/en/",
        "output": "./example/lipsync/en/"
    }]
}
```

Export formats include those supported by Rhubarb as well as `mp3` / `webm`, which embed lipsync timings into the source audio (ID3 SYLT or WebVTT track).

Use `exportFormat`, `exports`, or omit/`null` with the same string | array | all semantics as Rhubarb (see Allosaurus above).

For exporting to JSON, you can set `compress` to `true` for the format to use JSON arrays similar to Rhubarb's shorter `tsv` format.

### Transcription

This audio-to-captions service requires audio as input and will download a captions JSON file delineating captions with timestamps using Amazon Transcription. You can set Transcription settings in `cheerfully.json` like so:

```javascript
{
    "transcription": [{
        "format": "sami",
        "language": "en-US",
        "limit": 40,
        "prependSpeaker": "[]",
        "script": "./example/script.json",
        "src": "./example/vo/en/",
        "nowrap": [],
        "output": "./example/captions/en/"
    }]
}
```

Transcription supports the following formats:

* JSON
* LRC
* MP3 (Embedded in source MP3 as a SYLT ID3 tag labeled "captions".)
* WebM (Embedded WebVTT track titled `captions` / `words`. Accepts `.webm` / `.weba` sources; embeds keep the source extension. Dutifully reads via `music-metadata`; embedding is server-side.)
* SAMI / SMI
* SRT
* VTT

Use `format`, `exports`, or omit/`null`:

* **string** — one format (for example `"vtt"`)
* **array** — multiple formats (for example `"exports": ["json", "vtt", "srt"]`)
* **`null` / omit on `exports`** — all supported formats in one Cheerfully run

```javascript
{
    "transcription": [{
        "exports": ["json", "vtt", "srt"],
        "language": "en-US",
        "script": "./example/script.json",
        "src": "./example/vo/en/",
        "output": "./example/captions/en/"
    }]
}
```

Specify `limit` to set the maximum number of characters for a single caption line. The default is `40`.

If your scripts include any phrases that should remain unbroken by the captioning process, add them to the `nowrap` list. For example: `"nowrap": ["Makefully Studios"]`.

Script lines may include an optional `class` (for example `"title"` or `"stage"`). In VTT exports this becomes a cue class span (`<c.title>…</c>`). In SAMI/SMI the paragraph `Class` is the job language plus `CC` (for example `ENUSCC` for `en-US`); when a speaker and/or script `class` is present, the dialog is wrapped in `<SPAN Class="…">` (for example `Class="todd stage"`). In JSON exports it is included on each caption entry. SRT, LRC, and MP3 SYLT ignore it.

Script lines may also include an optional `events` array for one-shot timed markers. Entries may be:

* a **number** — add to the running absolute time offset (ms)
* a **string** `"<phrase"` / `">phrase"` — set the offset to just before/after that phrase in the caption (first word may be an incomplete suffix, last word an incomplete prefix); unmatched phrases leave the offset unchanged and are warned/logged for the client; any other string fires that event at the current offset
* an **object** `{ "event", "time"?, "before"?, "after"? }` — fires `event`; optional fields set the absolute offset (`time` wins over `before` over `after`; same phrase edge rules)

Cheerfully resolves these against caption timings and exports them in parallel using the same caption `format` (`events.json`, `{id}.events.vtt` / `.srt` / `.sami` / `.smi` / `.lrc`, or a separate MP3 SYLT frame with content type `EVENTS` labeled `"events"`).

### Provider umbrellas (`translate`, `lipsync`, `voiceover`)

Dutifully logical services pick a Cheerfully processor via per-job `provider` (stripped before upload):

| Dutifully `-service` | `provider` | Default | Cheerfully target |
| --- | --- | --- | --- |
| `translate` | `amazon`, `deepl`, `google`, `microsoft` | `amazon` | `amazontranslate`, `deepl`, `googletranslate`, `microsofttranslate` |
| `lipsync` | `rhubarb`, `allosaurus` | `rhubarb` | same as provider |
| `voiceover` | `polly`, `elevenlabs` | `elevenlabs` | same as provider |

Concrete keys (`deepl`, `polly`, `rhubarb`, …) still work without `provider`.

```javascript
{
    "translate": [{
        "provider": "amazon",
        "script": "./example/script.json",
        "language": "en-US",
        "languages": ["es-ES", "fr-FR"],
        "output": "./example/scripts/",
        "ignore": ["Makefully Studios"]
    }, {
        "script": "./example/strings.csv",
        "language": "en-US",
        "languages": ["es-ES", "fr-FR"],
        "output": "./example/scripts/"
    }],
    "voiceover": [{
        "provider": "elevenlabs",
        "script": "./example/script.json",
        "output": "./example/vo/en/",
        "voice": "21m00Tcm4TlvDq8ikWAM"
    }],
    "lipsync": [{
        "provider": "rhubarb",
        "src": "./example/vo/en/",
        "output": "./example/lipsync/en/"
    }]
}
```

Translate job fields:

* `script` — path to a Cheerfully `.json` script or a language-matrix `.csv` / `.tsv` (first column = ids, first row = language tags).
* `language` — source locale (CSV: source column). Matrix jobs require this; JSON may use `auto`.
* `languages` — target locales to produce or fill.
* `format` / `exports` — optional. Defaults to the source extension (`json`, `csv`, or `tsv`).
* `ignore` — phrases left untranslated.
* `provider` — MT engine (see table); default `amazon`.

JSON sources write `{lang}/{basename}.{ext}` under `output` (`catalog` → `{lang}.json`). CSV/TSV sources write an updated matrix file and leave existing non-empty cells unchanged.

Unchanged JSON translations skip per target language from the job manifest (source files + language + formats + provider). Matrix CSV/TSV jobs skip as a whole listing, because the filled matrix is one shared artifact.

Supported formats: `json`, `i18n`, `catalog`, `csv`, `tsv`, `po`, `xliff`, `properties`, `yml` / `yaml`, `strings`, `xml`.

`catalog` writes flat key → caption JSON as `{lang}.json` (app localization layout). `i18n` uses the same payload under `{lang}/{basename}.i18n.json`.

## Example

Find an example script in the `./examples/` folder. You can run either `npm run test-elevenlabs` or `npm run test-polly` to create VO tracks in the examples folder that you can then use to try out `npm run test-rhubarb` and `npm run test-transcription`. Sample sprites for atlas packing are under `./example/sprites/`; run `npm run test-packfully` to pack them into `./example/atlases/`. Run `npm run test-translate` to translate `./example/script.json` and `./example/strings.csv` into `./example/scripts/`.

These examples are specified using a JSON definition in `./cheerfully.json` which you can copy or modify to set different generation parameters as supported by Cheerfully.

---

Maintainers: see [PUBLISHING.md](PUBLISHING.md) for npm trusted publishing setup.
