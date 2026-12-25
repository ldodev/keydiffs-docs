// Remakes the example videos and stills in /media by asking the KeyDiffs MCP server for them.
//
//   node scripts/media.mjs                            uses the published package
//   node scripts/media.mjs ../keydiffs/mcp/dist/server.js   uses a local build
//
// Needs ffmpeg.
import { execFile, spawn } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const media = join(dirname(fileURLToPath(import.meta.url)), "../media");
const temp = await mkdtemp(join(tmpdir(), "keydiffs-docs-"));

const cart = {
  filename: "Cart.tsx",
  before: `function Cart({ items }) {
  const [total, setTotal] = useState(0)

  useEffect(() => {
    let sum = 0
    for (const item of items) {
      sum += item.price * item.quantity
    }
    setTotal(sum)
  }, [items])

  return <Checkout total={total} />
}`,
  after: `function Cart({ items }) {
  const total = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0,
  )

  return <Checkout total={total} />
}`,
};

const user = {
  filename: "user.ts",
  before: `function loadUser(id: string) {
  return fetch(\`/api/users/\${id}\`)
    .then((response) => response.json())
    .then((user) => {
      cache.set(id, user)
      return user
    })
    .catch((error) => report(error))
}`,
  after: `async function loadUser(id: string) {
  try {
    const response = await fetch(\`/api/users/\${id}\`)
    const user = await response.json()
    cache.set(id, user)
    return user
  } catch (error) {
    report(error)
  }
}`,
};

const modal = {
  filename: "modal.css",
  before: `.modal {
  position: absolute;
  top: 50%;
  left: 50%;
  margin-top: -150px;
  margin-left: -200px;
  width: 400px;
}`,
  after: `.modal {
  position: fixed;
  inset: 0;
  margin: auto;
  width: 400px;
}`,
};

const themes = [
  "vesper", "tokyo-night", "rose-pine", "catppuccin-mocha", "poimandres", "kanagawa-wave",
  "night-owl", "vitesse-black", "github-light", "rose-pine-dawn", "vitesse-light", "solarized-light",
];
const brief = { hold: 0.4, morph: 0.4 };

/** Each one is `render_diff` input. Videos keep the clip, stills keep the moment after it lands. */
const videos = {
  hero: { ...cart, loop_back: true },
  ...Object.fromEntries(
    ["smooth", "snappy", "springy"].map((easing) => [`easing/${easing}`, { ...modal, easing, frame: "square", loop_back: true, hold: 0.8 }]),
  ),
};
const stills = {
  ...Object.fromEntries(themes.map((theme) => [`themes/${theme}`, { ...user, ...brief, theme }])),
  ...Object.fromEntries(["pleats", "glow", "plain"].map((backdrop) => [`backdrops/${backdrop}`, { ...modal, ...brief, backdrop }])),
  "backdrops/color": { ...modal, ...brief, backdrop: "color", color: "#5b5bd6" },
  "backdrops/gradient": { ...modal, ...brief, backdrop: "gradient", gradient_from: "#ff8a4c", gradient_to: "#7a3cff" },
};

const local = process.argv[2];

/** One server draws one video at a time, so several of them share the work. */
async function connect() {
  const server = local
    ? spawn(process.execPath, [local], { stdio: ["pipe", "pipe", "inherit"] })
    : spawn("npx", ["-y", "keydiffs"], { stdio: ["pipe", "pipe", "inherit"], shell: process.platform === "win32" });
  let id = 0;
  const waiting = new Map();
  createInterface({ input: server.stdout }).on("line", (line) => {
    const message = JSON.parse(line);
    waiting.get(message.id)?.(message);
  });
  const send = (message) => server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  const ask = (method, params) =>
    new Promise((resolve, reject) => {
      waiting.set(++id, ({ result, error }) => {
        if (error || result.isError) reject(new Error(error?.message ?? result.content[0].text));
        else resolve(result);
      });
      send({ id, method, params });
    });
  await ask("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "keydiffs-docs", version: "1.0.0" },
  });
  send({ method: "notifications/initialized" });
  return { ask, close: () => server.kill() };
}

/** Renders an HD MP4 and returns where it was saved. */
async function render({ ask }, name, input) {
  const output_path = join(temp, `${name.replace("/", "-")}.mp4`);
  await ask("tools/call", { name: "render_diff", arguments: { ...input, output_path } });
  return output_path;
}

const ffmpeg = async (...args) => {
  const out = args.at(-1);
  await mkdir(dirname(out), { recursive: true });
  await run("ffmpeg", ["-v", "error", "-y", ...args]);
  console.log(out.slice(media.length + 1));
};

async function makeVideo(server, name, input) {
  const file = await render(server, name, input);
  const size = `scale=${input.frame === "square" ? 720 : 1280}:-2:flags=lanczos`;
  await ffmpeg("-i", file, "-vf", size, "-c:v", "libx264", "-crf", "21", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", join(media, `${name}.mp4`));
  await ffmpeg("-i", file, "-vf", size, "-frames:v", "1", "-quality", "84", join(media, `${name}.webp`));
}

async function makeStill(server, name, input) {
  const file = await render(server, name, input);
  await ffmpeg("-ss", "0.85", "-i", file, "-vf", "scale=iw*0.625:-2:flags=lanczos", "-frames:v", "1", "-quality", "84", join(media, `${name}.webp`));
}

/** The four shapes side by side at the same height, with clear gaps. */
async function makeShapes(server) {
  const files = [];
  for (const frame of ["wide", "square", "portrait", "story"]) {
    files.push(await render(server, `shape-${frame}`, { ...modal, ...brief, frame }));
  }
  const pads = files.map((_, i) => `[${i}]scale=-2:600:flags=lanczos,format=rgba,pad=iw+${i < 3 ? 36 : 0}:ih:0:0:color=0x00000000[s${i}]`);
  const row = files.map((_, i) => `[s${i}]`).join("");
  await ffmpeg(...files.flatMap((file) => ["-ss", "0.85", "-i", file]), "-filter_complex", `${pads.join(";")};${row}hstack=4`, "-frames:v", "1", "-c:v", "libwebp", "-pix_fmt", "yuva420p", "-quality", "84", join(media, "shapes.webp"));
}

const jobs = [
  makeShapes,
  ...Object.entries(videos).map(([name, input]) => (server) => makeVideo(server, name, input)),
  ...Object.entries(stills).map(([name, input]) => (server) => makeStill(server, name, input)),
];
const servers = [];
try {
  await Promise.all(
    Array.from({ length: Math.min(4, Math.ceil(availableParallelism() / 4)) }, async () => {
      const server = await connect();
      servers.push(server);
      while (jobs.length) await jobs.shift()(server);
    }),
  );
} finally {
  servers.forEach((server) => server.close());
  await rm(temp, { recursive: true, force: true });
}
