# KeyDiffs docs

The documentation for [KeyDiffs](https://github.com/ldodev/keydiffs), built with [Mintlify](https://mintlify.com).

## Preview

```bash
npm i -g mint
mint dev
```

It opens at `http://localhost:3000`. Before you push:

```bash
mint validate
mint broken-links --check-anchors
```

Every push to `main` publishes to [keydiffs.com/docs](https://keydiffs.com/docs).

Mintlify adds `/docs` to links, images and videos by itself, but not to a video's `poster`, so write that one out in full: `poster="/docs/media/hero.webp"`.

## Where things are

| Path | What it holds |
| --- | --- |
| `docs.json` | Navigation, colours and links |
| `web/`, `agents/`, `reference/`, `help/` | Pages |
| `snippets/` | Options shared by both MCP tool pages |
| `media/` | Example videos and stills |
| `images/` | Screenshots of the app |

## Remake the examples

Everything in `media/` except `preview.jpg` comes from the KeyDiffs MCP server. If the renderer or themes change, run this. It needs ffmpeg.

```bash
node scripts/media.mjs
```

## Licence

[MIT](LICENSE)
