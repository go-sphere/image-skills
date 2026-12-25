#!/usr/bin/env bun

import { mkdtemp } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, extname, join } from "node:path";

const MINIMUM_BUN_VERSION = "1.3.14"; // First release with Bun.Image.
const CONFIG_PATH = join(homedir(), ".config/generate-image/config.json");
const DEFAULT_BASE_URL = "https://api.openai.com/v1";
const REQUEST_TIMEOUT_MS = 60_000;
const DOWNLOAD_TIMEOUT_MS = 300_000;
const MAX_RESPONSE_BYTES = 512 * 1024 * 1024;
const MAX_REFERENCE_BYTES = 20 * 1024 * 1024;
const SUBMIT_ATTEMPTS = 3;
const DEFAULT_TIMEOUT_SECONDS = 900;
const DEFAULT_SVG_AUTHOR = { model: "gpt-5.6-sol", reasoning: { effort: "low" } };

const DEFAULT_MODEL = "gpt";
// Short names. The config file adds more and can replace these.
const MODELS: Record<string, string> = {
  gpt: "gpt-image-2.6-flare",
  sunburst: "gpt-image-2.6-sunburst",
};
// Short names used in the documentation whose IDs differ between providers.
const PROVIDER_MODELS = ["banana", "seedream"];
// The first matching ID picks the request builder; others get a generic request.
// Fixed-price "-ext" variants take fewer parameters, so they are generic too.
const BUILDERS: [pattern: RegExp, build: (spec: Spec) => JsonObject][] = [
  [/gpt-image-2\.[56](?!.*-ext)/, buildGpt],
  [/nano-banana-3(?!.*-ext)/, buildBanana],
  [/seedream-5[-.]5(?!.*-ext)/, buildSeedream],
];

const FORMATS: Record<string, Format | undefined> = {
  ".png": "png",
  ".jpg": "jpeg",
  ".jpeg": "jpeg",
  ".webp": "webp",
  ".gif": "gif",
  ".svg": "svg",
};
const TIER_AREA = {
  "1k": 1024 ** 2,
  "1.5k": 1536 ** 2,
  "2k": 2048 ** 2,
  "4k": 4096 ** 2,
  "8k": 8192 ** 2,
};
const BANANA_RATIOS = [
  "1:1", "3:2", "2:3", "4:3", "3:4", "5:4", "4:5", "16:9", "9:16", "21:9",
  "4:1", "1:4", "8:1", "1:8",
];
const MAX_PIXELS = 8_294_400; // GPT Image 2.6 and Seedream 5.5.
const SMALL_REFERENCE = 512; // Pixel art below this is enlarged before upload.
const HAZE_ALPHA = 16; // Pixels fainter than this count as empty.
const MAX_STRETCH = 0.03; // Largest aspect-ratio change hidden by a resize.

type Format = "png" | "jpeg" | "webp" | "gif" | "svg";
type Tier = keyof typeof TIER_AREA;
type JsonObject = Record<string, unknown>;

type ValueOption =
  | "--prompt" | "--prompt-file" | "--out" | "--model" | "--size"
  | "--resolution" | "--quality" | "--mask" | "--n" | "--frames" | "--frame-ms"
  | "--extra" | "--timeout" | "--task-id" | "--in" | "--grid" | "--names"
  | "--query";
type FlagOption = "--transparent" | "--pixel-art" | "--force" | "--dry-run";
type Options = Partial<
  Record<ValueOption, string> & Record<FlagOption, boolean> & { "--ref": string[] }
>;
type Command = "generate" | "resume" | "slice" | "convert" | "models";

interface OptionNames {
  values: ValueOption[];
  repeated?: "--ref"[];
  flags?: FlagOption[];
}

interface Config {
  apiKey: string;
  baseUrl: string;
  inputEndpoint: "edits" | "generations";
  model: string;
  models: Record<string, string>;
  pollMs: number;
}

interface Output {
  path: string;
  format: Format;
  force: boolean;
  pixelArt: boolean;
}

// --size is either a ratio such as 16:9 or exact pixels.
type Size =
  | { name: string; ratio: number; width?: undefined; height?: undefined }
  | { name?: undefined; ratio: number; width: number; height: number };

// What saving a result needs. The resume command knows only this much.
interface SaveSpec {
  output: Output;
  size: Size | null;
  transparent: boolean;
}

interface Spec extends SaveSpec {
  model: string;
  prompt: string;
  refs: string[];
  mask?: string;
  resolution?: Tier;
  quality?: string;
  n: number;
  frames?: number;
  frameMs?: number;
  extra: JsonObject;
  timeoutMs: number;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

// Four bytes per pixel: red, green, blue, alpha.
interface Pixels {
  width: number;
  height: number;
  data: Uint8Array;
}

interface AlphaReport {
  transparent_percent?: number;
  content_box?: Box;
}

interface SavedFile extends AlphaReport {
  path: string;
  format: Format;
  width?: number;
  height?: number;
  bytes: number;
  warnings: string[];
}

interface ErrorDetails {
  cause?: unknown;
  hint?: string;
  reason?: unknown;
  param?: unknown;
  url?: string;
  task_id?: string;
  http_status?: number;
  // Not printed:
  transient?: boolean; // Asking again may help.
  unclear?: boolean; // The request may have been accepted.
  retryAfter?: number; // Seconds.
}

const OPTIONS: Record<Command, OptionNames> = {
  generate: {
    values: [
      "--prompt", "--prompt-file", "--out", "--model", "--size",
      "--resolution", "--quality", "--mask", "--n", "--frames", "--frame-ms",
      "--extra", "--timeout",
    ],
    repeated: ["--ref"],
    flags: ["--transparent", "--pixel-art", "--force", "--dry-run"],
  },
  resume: {
    values: ["--task-id", "--out", "--size", "--timeout"],
    flags: ["--transparent", "--pixel-art", "--force"],
  },
  slice: {
    values: ["--in", "--grid", "--out", "--names", "--size"],
    flags: ["--pixel-art", "--force"],
  },
  convert: {
    values: ["--in", "--out", "--size"],
    flags: ["--transparent", "--pixel-art", "--force"],
  },
  models: { values: ["--query"] },
};

class ClientError extends Error {
  code: string;
  details: ErrorDetails;

  constructor(code: string, message: string, details: ErrorDetails = {}) {
    super(message, { cause: details.cause });
    this.name = "ClientError";
    this.code = code;
    this.details = { ...details, cause: undefined };
  }
}

async function main() {
  const [command = "help", ...args] = Bun.argv.slice(2);
  if (["help", "--help", "-h"].includes(command)) {
    printHelp();
    return;
  }
  if (!isKeyOf(OPTIONS, command)) {
    throw new ClientError("unknown_command", `Unknown command: ${command}`);
  }
  const options = parseOptions(args, OPTIONS[command]);
  assertRuntime();
  await { generate, resume, slice, convert, models }[command](options);
}

function printHelp() {
  console.log(`Generate image assets and save them as local files

Usage: bun --config=<scripts>/bunfig.toml \\
  --tsconfig-override=<scripts>/tsconfig.runtime.json \\
  <scripts>/imagegen.ts <command>

Commands:
  generate --prompt TEXT --out PATH [options]
    --prompt-file PATH     Read the prompt from a file, or - for stdin
    --out PATH             .png .jpg .webp .gif or .svg; the extension sets the format
    --model NAME           gpt, sunburst, a name from the config file, or a model ID
    --size SIZE            Ratio such as 16:9, or exact pixels such as 1200x630
    --resolution TIER      1k (default), 1.5k, 2k, 4k, 8k
    --transparent          Transparent background
    --pixel-art            Resize without smoothing, make edges fully hard, and
                           enlarge small --ref files
    --quality LEVEL        low, medium (default), high, xhigh, max; GPT only
    --ref PATH|URL         Reference image; repeat for more
    --mask PATH|URL        Edit only the white area of the first --ref; banana only
    --n COUNT              Variations, 1-4; saved as name-1, name-2, ...
    --frames N             GIF frames, 2-16
    --frame-ms N           GIF frame duration
    --extra JSON           Extra request fields, merged last
    --timeout SECONDS      Default ${DEFAULT_TIMEOUT_SECONDS}
    --force                Overwrite existing files
    --dry-run              Print the request without sending it
  resume --task-id ID --out PATH [--size WxH] [--transparent] [--pixel-art]
                           Collect a task that was submitted earlier; only for
                           providers that answer with a task ID
  slice --in PATH --grid COLSxROWS --out DIR [--names a,b,...] [--size WxH]
        [--pixel-art] [--force]
                           Cut a sheet into centered PNG files; works offline
  convert --in PATH --out PATH [--size WxH] [--transparent] [--pixel-art]
        [--force]
                           Save an image in another size or format; works offline
  models [--query TEXT]    List the image model IDs of the provider

Settings are read from ${CONFIG_PATH}:
  api_key                  Required
  base_url                 Including the version. Default: ${DEFAULT_BASE_URL}
  input_endpoint           Where --ref images go: edits (default) or generations
  model                    Default for --model
  models                   Short names for model IDs`);
}

function parseOptions(args: string[], names: OptionNames): Options {
  const values: string[] = names.values;
  const repeated: string[] = names.repeated ?? [];
  const flags: string[] = names.flags ?? [];
  const options: Record<string, string | true> = {};
  const lists: Record<string, string[]> = {};
  for (let index = 0; index < args.length; index += 1) {
    const [name, inline] = args[index].split(/=(.*)/s);
    if (flags.includes(name) && inline === undefined) {
      options[name] = true;
      continue;
    }
    const isRepeated = repeated.includes(name);
    if (!isRepeated && !values.includes(name)) {
      throw new ClientError("unknown_option", `Unknown option: ${args[index]}`);
    }
    const value = inline ?? args[(index += 1)];
    if (value === undefined || value.trim() === "") {
      throw new ClientError("missing_value", `Missing value for ${name}`);
    }
    if (isRepeated) {
      (lists[name] ??= []).push(value);
    } else if (Object.hasOwn(options, name)) {
      throw new ClientError("duplicate_option", `${name} was given twice`);
    } else {
      options[name] = value;
    }
  }
  return { ...options, ...lists };
}

// Without these two files, Bun loads bunfig.toml, .env, and tsconfig.json from the
// current directory, so an untrusted project could run code and read the key.
const REQUIRED_FLAGS = {
  "--config": "bunfig.toml",
  "--tsconfig-override": "tsconfig.runtime.json",
};

function assertRuntime() {
  if (!Bun.semver.satisfies(Bun.version, `>=${MINIMUM_BUN_VERSION}`)) {
    throw new ClientError(
      "unsupported_bun_version",
      `Bun ${MINIMUM_BUN_VERSION} or newer is required; found ${Bun.version}.`,
    );
  }
  const flags = Object.entries(REQUIRED_FLAGS);
  const isSet = (flag: string) =>
    process.execArgv.some((argument) => argument.startsWith(`${flag}=`));
  if (!flags.every(([flag]) => isSet(flag))) {
    const command = flags.map(([flag, name]) => `${flag}=${join(import.meta.dir, name)}`);
    throw new ClientError(
      "bun_flags_required",
      `Run this client with: bun ${command.join(" ")} ${import.meta.path}`,
    );
  }
}

async function loadConfig(): Promise<Config> {
  const fail: (code: string, message: string) => never = (code, message) => {
    throw new ClientError(code, message, {
      hint: "The format and examples are in references/providers.md of this skill.",
    });
  };
  const file = Bun.file(CONFIG_PATH);
  if (!(await file.exists())) {
    fail("config_missing", `Create ${CONFIG_PATH} with an "api_key".`);
  }
  let config: unknown;
  try {
    config = await file.json();
  } catch {}
  if (!isPlainObject(config)) {
    return fail("invalid_config", `${CONFIG_PATH} is not a JSON object.`);
  }
  const {
    api_key: apiKey,
    base_url: baseUrl = DEFAULT_BASE_URL,
    input_endpoint: inputEndpoint = "edits",
    model = DEFAULT_MODEL,
    models = {},
    poll_interval_ms: pollMs = 3000,
  } = config;
  if (typeof apiKey !== "string" || !apiKey.trim() || apiKey === "YOUR_API_KEY") {
    return fail("api_key_required", `Set "api_key" in ${CONFIG_PATH}.`);
  }
  if (typeof baseUrl !== "string" || !isSecureUrl(baseUrl)) {
    return fail(
      "invalid_config",
      '"base_url" must be an HTTPS URL without credentials. HTTP is allowed only for loopback hosts.',
    );
  }
  if (new URL(baseUrl).pathname === "/") {
    fail("invalid_config", '"base_url" must include the API version, such as /v1.');
  }
  if (inputEndpoint !== "edits" && inputEndpoint !== "generations") {
    return fail("invalid_config", '"input_endpoint" must be "edits" or "generations".');
  }
  if (!isName(model) || !isPlainObject(models) || !hasOnlyNames(models)) {
    return fail("invalid_config", '"model" and the values in "models" must be model names.');
  }
  if (process.platform !== "win32" && (await file.stat()).mode & 0o077) {
    console.error(`Other users can read the API key. Run: chmod 600 ${CONFIG_PATH}`);
  }
  return {
    apiKey: apiKey.trim(),
    baseUrl: baseUrl.replace(/\/+$/, ""),
    inputEndpoint,
    model,
    models: { ...MODELS, ...models },
    pollMs: Number(pollMs),
  };
}

function isName(value: unknown): value is string {
  return typeof value === "string" && value !== "";
}

function hasOnlyNames(models: JsonObject): models is Record<string, string> {
  return Object.values(models).every(isName);
}

function isKeyOf<T extends object>(object: T, key: PropertyKey): key is keyof T {
  return Object.hasOwn(object, key);
}

function isPlainObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSecureUrl(value: string) {
  const url = URL.parse(value);
  if (url === null || url.username || url.password) return false;
  if (url.protocol === "https:") return true;
  return (
    url.protocol === "http:" &&
    /^(localhost|\[::1\]|127\.\d+\.\d+\.\d+)$/.test(url.hostname)
  );
}

// ---------------------------------------------------------------- commands

async function generate(options: Options) {
  const config = await loadConfig();
  const spec = await readSpec(options, config);
  const build =
    BUILDERS.find(([pattern]) => pattern.test(spec.model))?.[1] ?? buildGeneric;
  const { endpoint, inputs } = placeReferences(spec, config);
  const request = { model: spec.model, ...build(spec), ...inputs, ...spec.extra };
  if (options["--dry-run"]) {
    printJson({ endpoint, request: shortenDataUrls(request) });
    return;
  }

  await assertWritable(spec.output, spec.n);
  const response = await submit(config, endpoint, request, spec.timeoutMs);
  if (findImages(response).length > 0) {
    await deliver(response, spec);
    return;
  }
  // Some providers answer with a task to poll instead of the image.
  const taskId = findTaskId(response);
  if (!taskId) {
    throw new ClientError(
      "invalid_response",
      "The response has neither an image nor a task ID.",
      { hint: CHARGED_HINT },
    );
  }
  console.error(`Submitted ${taskId} to ${spec.model}; waiting for the result.`);
  await collect(config, taskId, spec);
}

async function resume(options: Options) {
  const config = await loadConfig();
  const taskId = required(options, "--task-id");
  const output = readOutput(options);
  await assertWritable(output, 1);
  await collect(config, taskId, {
    output,
    size: parseSize(options["--size"]),
    transparent: options["--transparent"] ?? false,
    timeoutMs: readTimeout(options),
  });
}

async function convert(options: Options) {
  const output = readOutput(options);
  if (isVectorOrGif(output)) {
    throw unsupported("convert writes only PNG, JPEG, and WebP.");
  }
  const size = parseSize(options["--size"]);
  if (size && !size.width) {
    throw new ClientError("invalid_size", "--size needs pixels, such as 1200x630.");
  }
  const source = required(options, "--in");
  await assertWritable(output, 1);
  let saved: SavedFile;
  try {
    const bytes = await Bun.file(source).bytes();
    const transparent = options["--transparent"] ?? false;
    saved = await saveImage(bytes, output.path, { output, size, transparent });
  } catch (cause) {
    throw new ClientError(
      "convert_failed",
      `Could not convert ${source}: ${messageOf(cause)}`,
      { cause },
    );
  }
  const { warnings, ...file } = saved;
  printJson({ files: [file], ...(warnings.length > 0 && { warnings }) });
}

// Cuts a sheet of separate objects into one PNG per cell, all at the same scale.
async function slice(options: Options) {
  const source = required(options, "--in");
  const directory = required(options, "--out");
  const grid = /^([1-9]\d?)x([1-9]\d?)$/i.exec(required(options, "--grid"));
  if (!grid) {
    throw new ClientError("invalid_grid", "--grid must look like 3x2.");
  }
  const [columns, rows] = [Number(grid[1]), Number(grid[2])];
  const count = columns * rows;
  const names =
    options["--names"]?.split(",").map((name) => name.trim()) ??
    Array.from({ length: count }, (_, index) => `${index + 1}`);
  if (
    names.length !== count ||
    new Set(names).size !== count ||
    names.some((name) => !/^[\p{L}\p{N}_-]+$/u.test(name))
  ) {
    throw new ClientError(
      "invalid_names",
      `--names needs ${count} different names made of letters, digits, - and _.`,
    );
  }
  let sheet: Pixels | undefined;
  try {
    sheet = await readPixels(new Bun.Image(await Bun.file(source).bytes()));
  } catch (cause) {
    throw new ClientError("invalid_input", `Could not read ${source}.`, { cause });
  }
  if (!sheet) throw new ClientError("invalid_input", `Could not read ${source}.`);

  const width = Math.floor(sheet.width / columns);
  const height = Math.floor(sheet.height / rows);
  const size = parseSize(options["--size"]);
  const fits = (ratio: number) => Math.abs(width / height / ratio - 1) <= MAX_STRETCH;
  if (size && !(size.width && fits(size.ratio))) {
    throw new ClientError(
      "invalid_size",
      `Each cell is ${width}x${height}. --size needs pixels in the same shape.`,
    );
  }
  const pixelArt = options["--pixel-art"] ?? false;
  const paths = names.map((name) => join(directory, `${name}.png`));
  for (const path of paths) {
    await assertWritable({ path, force: options["--force"] ?? false }, 1);
  }
  const files = [];
  const warnings: string[] = [];
  for (const [index, path] of paths.entries()) {
    const x = (index % columns) * width;
    const y = Math.floor(index / columns) * height;
    let cell = crop(sheet, { x, y, width, height });
    const { content_box: box, transparent_percent } = measureAlpha(cell);
    if (transparent_percent === 100) {
      warnings.push(`${path} is empty: the sheet may use another grid.`);
    } else if (box) {
      const [right, bottom] = [box.x + box.width, box.y + box.height];
      if (box.x === 0 || box.y === 0 || right === width || bottom === height) {
        warnings.push(`${path} touches the edge of its cell and may be cut off.`);
      }
      cell = crop(sheet, {
        x: x + box.x - Math.floor((width - box.width) / 2),
        y: y + box.y - Math.floor((height - box.height) / 2),
        width,
        height,
      }, { x, y, width, height });
    }
    if (pixelArt) hardenAlpha(cell);
    let image = new Bun.Image(encodePng(cell));
    if (size?.width) {
      image = image.resize(size.width, size.height, {
        filter: pixelArt ? "nearest" : "lanczos3",
      });
    }
    const bytes = await image.png().bytes();
    await Bun.write(path, bytes);
    files.push({
      path,
      width: size?.width ?? width,
      height: size?.height ?? height,
      bytes: bytes.length,
    });
  }
  printJson({ files, ...(warnings.length > 0 && { warnings }) });
}

async function models(options: Options) {
  const config = await loadConfig();
  const { data } = await requestJson(config, "/models");
  if (!Array.isArray(data)) {
    throw new ClientError("invalid_response", "The model list was unreadable.");
  }
  const query = options["--query"]?.toLowerCase();
  const pattern = /image|banana|seedream|flux|midjourney|dall-e/;
  const ids = data
    .map((model) => model?.id)
    .filter((id) => typeof id === "string")
    .filter((id) =>
      query ? id.toLowerCase().includes(query) : pattern.test(id.toLowerCase()),
    )
    .sort();
  printJson({ base_url: config.baseUrl, names: config.models, models: ids });
}

// ----------------------------------------------------------------- options

function required(options: Options, name: ValueOption) {
  const value = options[name]?.trim();
  if (!value) throw new ClientError("missing_option", `${name} is required.`);
  return value;
}

function resolveModel(name: string, { models }: Config) {
  if (Object.hasOwn(models, name)) return models[name];
  if (PROVIDER_MODELS.includes(name)) {
    throw new ClientError(
      "model_not_configured",
      `The config file has no model ID for "${name}".`,
      {
        hint: `Use gpt, or add the ID under "models" in ${CONFIG_PATH} if the provider offers this model.`,
      },
    );
  }
  return name;
}

async function readSpec(options: Options, config: Config): Promise<Spec> {
  const output = readOutput(options);
  const { format } = output;
  const transparent = options["--transparent"] ?? false;
  if (transparent && format === "jpeg") {
    throw unsupported("JPEG has no transparency. Use .png or .webp.");
  }
  const animated = format === "gif";
  if (!animated && (options["--frames"] || options["--frame-ms"])) {
    throw unsupported("--frames and --frame-ms need a .gif output.");
  }
  const read = (source: string) => readReference(source, output);
  const refs = await Promise.all((options["--ref"] ?? []).map(read));
  const mask = options["--mask"] ? await read(options["--mask"]) : undefined;
  if (mask && refs.length === 0) {
    throw unsupported("--mask edits the first --ref, so --ref is required.");
  }
  const resolution = options["--resolution"]?.toLowerCase();
  if (resolution !== undefined && !isKeyOf(TIER_AREA, resolution)) {
    throw new ClientError(
      "invalid_resolution",
      `--resolution must be one of: ${Object.keys(TIER_AREA).join(", ")}.`,
    );
  }
  return {
    output,
    transparent,
    refs,
    mask,
    resolution,
    model: resolveModel(options["--model"] ?? config.model, config),
    prompt: await readPrompt(options),
    size: parseSize(options["--size"]),
    quality: options["--quality"],
    n: readInteger(options, "--n", 1, 4) ?? 1,
    frames: readInteger(options, "--frames", 2, 16),
    frameMs: readInteger(options, "--frame-ms", 20, 60_000),
    extra: readExtra(options["--extra"]),
    timeoutMs: readTimeout(options),
  };
}

function readOutput(options: Options): Output {
  const path = required(options, "--out");
  const format = FORMATS[extname(path).toLowerCase()];
  if (!format) {
    throw new ClientError(
      "invalid_output",
      `--out must end in ${Object.keys(FORMATS).join(", ")}.`,
    );
  }
  return {
    path,
    format,
    force: options["--force"] ?? false,
    pixelArt: options["--pixel-art"] ?? false,
  };
}

async function readPrompt(options: Options) {
  const { "--prompt": prompt, "--prompt-file": path } = options;
  if (path === undefined && prompt !== undefined) return prompt;
  if (path === undefined || prompt !== undefined) {
    throw new ClientError(
      "prompt_required",
      "Provide exactly one of --prompt or --prompt-file.",
    );
  }
  const text = await (path === "-" ? Bun.stdin : Bun.file(path))
    .text()
    .catch((cause) => {
      throw new ClientError("prompt_file_error", `Could not read ${path}.`, {
        cause,
      });
    });
  if (text.trim() === "") {
    throw new ClientError("prompt_required", "The prompt file is empty.");
  }
  return text;
}

function parseSize(value: string | undefined): Size | null {
  if (value === undefined || value === "auto") return null;
  const [, width, separator, height] =
    /^(\d+(?:\.\d+)?)(:|x)(\d+(?:\.\d+)?)$/i.exec(value.trim()) ?? [];
  const ratio = Number(width) / Number(height);
  if (!(ratio > 0) || !Number.isFinite(ratio)) {
    throw invalidSize();
  }
  if (separator === ":") return { name: `${width}:${height}`, ratio };
  const size = { width: Number(width), height: Number(height), ratio };
  if (!Number.isInteger(size.width) || !Number.isInteger(size.height)) {
    throw invalidSize();
  }
  return size;
}

function invalidSize() {
  return new ClientError(
    "invalid_size",
    "--size must be a ratio such as 16:9 or exact pixels such as 1200x630.",
  );
}

function readInteger(
  options: Options,
  name: ValueOption,
  minimum: number,
  maximum: number,
) {
  if (options[name] === undefined) return undefined;
  const value = Number(options[name]);
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new ClientError(
      "invalid_number",
      `${name} must be an integer from ${minimum} to ${maximum}.`,
    );
  }
  return value;
}

function readTimeout(options: Options) {
  const seconds = readInteger(options, "--timeout", 1, 7200);
  return (seconds ?? DEFAULT_TIMEOUT_SECONDS) * 1000;
}

function readExtra(value: string | undefined): JsonObject {
  if (value === undefined) return {};
  let extra: unknown;
  try {
    extra = JSON.parse(value);
  } catch {}
  if (!isPlainObject(extra)) {
    throw new ClientError("invalid_extra", "--extra must be a JSON object.");
  }
  return extra;
}

// Local files travel inside the request, so they never get a public URL.
async function readReference(source: string, { pixelArt }: Output) {
  if (/^https?:\/\//i.test(source)) return source;
  let bytes: Uint8Array;
  try {
    bytes = await Bun.file(source).bytes();
  } catch (cause) {
    throw new ClientError("reference_error", `Could not read ${source}.`, {
      cause,
    });
  }
  let format = detectFormat(bytes);
  if (format === undefined || format === "svg") {
    throw new ClientError(
      "reference_error",
      `${source} is not a PNG, JPEG, WebP, or GIF image.`,
    );
  }
  if (bytes.length > MAX_REFERENCE_BYTES) {
    throw new ClientError(
      "reference_error",
      `${source} is larger than 20 MB. Shrink it first.`,
    );
  }
  if (pixelArt && format !== "gif") {
    const image = new Bun.Image(bytes);
    const { width, height } = await image.metadata();
    const scale = Math.floor(1024 / Math.max(width, height));
    if (Math.max(width, height) < SMALL_REFERENCE) {
      image.resize(width * scale, height * scale, { filter: "nearest" });
      bytes = await image.png().bytes();
      format = "png";
    }
  }
  return `data:image/${format};base64,${bytes.toBase64()}`;
}

// ---------------------------------------------------------- request builders

function buildGpt(spec: Spec): JsonObject {
  const { output, size, transparent } = spec;
  // GPT Image treats a mask as a hint and can paint it into the result.
  if (spec.mask) {
    throw unsupported(
      "GPT Image does not follow masks reliably. Use --model banana, or describe the area in the prompt.",
    );
  }
  const request: JsonObject = {
    prompt: describeTransparency(spec),
    quality: spec.quality ?? "medium",
    n: spec.n,
    // Exact pixels are resized locally, so fetch a lossless original.
    output_format: size?.width && !isVectorOrGif(output) ? "png" : output.format,
    ...(transparent && { background: "transparent" }),
  };
  if (output.format === "gif") {
    if (size && !size.width) {
      throw unsupported("GIF --size must be frame pixels, such as 512x512.");
    }
    return {
      ...request,
      size: size ? `${size.width}x${size.height}` : "512x512",
      frame_count: spec.frames ?? 9,
      frame_duration_ms: spec.frameMs ?? 120,
    };
  }
  if (output.format === "svg") {
    if (spec.n > 1) throw unsupported("SVG supports only --n 1.");
    request.svg = DEFAULT_SVG_AUTHOR;
  }
  const resolution = spec.resolution ?? "1k";
  if (!["1k", "2k", "4k"].includes(resolution)) {
    throw unsupported("GPT Image supports --resolution 1k, 2k, or 4k.");
  }
  if (size) {
    request.size = gptPixels(size, TIER_AREA[resolution]);
  } else if (resolution !== "1k") {
    throw unsupported("GPT Image needs --size, such as 1:1, for 2k and 4k.");
  }
  return request;
}

// GPT Image needs multiples of 16. Find the closest shape at a similar area.
function gptPixels(size: Size, tierArea: number) {
  const steepness = Math.max(size.ratio, 1 / size.ratio);
  if (steepness > 3 * (1 + MAX_STRETCH)) {
    throw unsupported(
      "GPT Image supports ratios up to 3:1. Use seedream up to 16:1, or banana for 4:1 and 8:1.",
    );
  }
  const area = targetArea(size, tierArea);
  let best = { width: 0, height: 0, score: Infinity };
  for (let width = 16; width <= 3840; width += 16) {
    const height = Math.round(width / size.ratio / 16) * 16;
    const pixels = width * height;
    if (height < 16 || height > 3840 || pixels > MAX_PIXELS) continue;
    if (Math.max(width, height) > 3 * Math.min(width, height)) continue;
    const stretch = Math.abs(width / height / size.ratio - 1);
    const score = stretch * 20 + Math.abs(pixels / area - 1);
    if (score < best.score) best = { width, height, score };
  }
  return `${best.width}x${best.height}`;
}

function buildSeedream(spec: Spec): JsonObject {
  const { output, size } = spec;
  if (isVectorOrGif(output)) {
    throw unsupported("Seedream has no GIF or SVG output. Use gpt.");
  }
  if (spec.mask) throw unsupported("Use --model banana with --mask.");
  if (spec.quality) throw unsupported("--quality works only with GPT Image.");
  if (spec.n > 1) {
    throw unsupported("Seedream makes one image per request. Run it again for more.");
  }
  const resolution = spec.resolution ?? "1k";
  if (resolution === "8k") throw unsupported("Seedream stops at 4k. Use banana.");
  if (!size && resolution === "4k") {
    throw unsupported("Seedream needs a --size ratio for 4k output.");
  }
  if (size && (size.ratio > 16 || size.ratio < 1 / 16)) {
    throw unsupported("Seedream supports ratios up to 16:1.");
  }
  let pixels = resolution.toUpperCase();
  if (size) {
    const area = targetArea(size, TIER_AREA[resolution]);
    const height = Math.floor(Math.sqrt(area / size.ratio));
    pixels = `${Math.floor(height * size.ratio)}x${height}`;
  }
  return {
    prompt: describeTransparency(spec),
    size: pixels,
    output_format: output.format === "jpeg" && !size?.width ? "jpeg" : "png",
    ...(spec.transparent && { background: "transparent" }),
  };
}

function buildBanana(spec: Spec): JsonObject {
  const { output, size, transparent } = spec;
  if (output.format === "gif") {
    throw unsupported("Nano Banana has no GIF output. Use gpt.");
  }
  if (spec.quality) throw unsupported("--quality works only with GPT Image.");
  if (spec.resolution === "1.5k") {
    throw unsupported("Nano Banana supports --resolution 1k, 2k, 4k, or 8k.");
  }
  const request: JsonObject = { prompt: describeTransparency(spec) };
  if (output.format === "svg") {
    if (spec.n > 1) throw unsupported("SVG supports only --n 1.");
    if (size && !BANANA_RATIOS.includes(describe(size))) {
      throw unsupported(`SVG --size must be one of: ${BANANA_RATIOS.join(", ")}.`);
    }
    return {
      ...request,
      task: "svg",
      resolution: "1K",
      ...(size && { size: size.name }),
    };
  }
  request.output_format = output.format === "jpeg" ? "jpeg" : "png";
  // A masked edit keeps the size and background of the base image.
  if (spec.mask) return request;

  let resolution: Tier = spec.resolution ?? "1k";
  if (size) {
    const name = BANANA_RATIOS.find(
      (ratio) => Math.abs(size.ratio / ratioOf(ratio) - 1) <= MAX_STRETCH,
    );
    if (!name) {
      throw unsupported(
        `Nano Banana cannot produce ${describe(size)}. Use gpt or seedream, or one of: ${BANANA_RATIOS.join(", ")}.`,
      );
    }
    request.size = name;
    if (size.width) {
      const area = Math.max(size.width * size.height * 0.95, TIER_AREA[resolution]);
      const tiers: Tier[] = ["1k", "2k", "4k", "8k"];
      const tier = tiers.find((name) => TIER_AREA[name] >= area);
      if (!tier) throw unsupported(`${describe(size)} is too large.`);
      resolution = tier;
    }
  }
  if (resolution === "8k" && spec.n > 1) {
    throw unsupported("8k supports only --n 1.");
  }
  return {
    ...request,
    resolution: resolution.toUpperCase(),
    n: spec.n,
    ...(transparent && { background: "transparent" }),
  };
}

function buildGeneric(spec: Spec): JsonObject {
  const { output, size } = spec;
  return {
    prompt: describeTransparency(spec),
    ...(size && { size: size.name ?? `${size.width}x${size.height}` }),
    ...(spec.resolution && { resolution: spec.resolution }),
    ...(spec.quality && { quality: spec.quality }),
    ...(spec.n > 1 && { n: spec.n }),
    ...(isVectorOrGif(output) && { output_format: output.format }),
    ...(spec.transparent && { background: "transparent", output_format: "png" }),
  };
}

// OpenAI takes reference images as files on /images/edits. Some gateways take them
// as image_urls on /images/generations instead.
function placeReferences(
  { refs, mask }: Spec,
  { inputEndpoint }: Config,
): { endpoint: string; inputs?: JsonObject } {
  if (refs.length === 0) return { endpoint: "/images/generations" };
  if (inputEndpoint === "generations") {
    const inputs = { image_urls: refs, ...(mask && { mask_url: mask }) };
    return { endpoint: "/images/generations", inputs };
  }
  const inputs = { "image[]": refs, ...(mask && { mask }) };
  return { endpoint: "/images/edits", inputs };
}

// Models sometimes ignore the background field when references are present.
function describeTransparency({ prompt, transparent }: Spec) {
  return transparent
    ? `${prompt.trim()}\n\nIsolated on a fully transparent background, with no backdrop, ground, or cast shadow.`
    : prompt;
}

function ratioOf(name: string) {
  const [width, height] = name.split(":").map(Number);
  return width / height;
}

function targetArea(size: Size, tierArea: number) {
  const wanted = size.width ? size.width * size.height : 0;
  if (wanted > MAX_PIXELS) {
    throw unsupported(
      `${describe(size)} exceeds ${MAX_PIXELS} pixels. Use banana, which reaches 8k.`,
    );
  }
  return Math.min(Math.max(wanted, tierArea), MAX_PIXELS);
}

function isVectorOrGif({ format }: Output) {
  return format === "gif" || format === "svg";
}

function describe(size: Size) {
  return size.name ?? `${size.width}x${size.height}`;
}

function unsupported(message: string) {
  return new ClientError("unsupported_option", message);
}

function shortenDataUrls(request: JsonObject) {
  return JSON.parse(
    JSON.stringify(request, (_, value) =>
      typeof value === "string" && value.startsWith("data:")
        ? `${value.slice(0, 40)}... (${value.length} characters)`
        : value,
    ),
  );
}

// --------------------------------------------------------------------- API

const CHARGED_HINT =
  "The request may have been accepted and charged. Tell the user before generating again.";

// Generating is paid and not repeatable, so only a clear "too many requests" is
// retried here.
async function submit(
  config: Config,
  endpoint: string,
  request: JsonObject,
  timeoutMs: number,
) {
  const isEdit = endpoint === "/images/edits";
  const options = {
    method: "POST",
    body: isEdit ? await encodeForm(request) : JSON.stringify(request),
    ...(!isEdit && { headers: { "Content-Type": "application/json" } }),
  };
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await requestJson(config, endpoint, options, timeoutMs);
    } catch (error) {
      if (!(error instanceof ClientError)) throw error;
      const { http_status: status = 0, unclear } = error.details;
      if (status === 429 && attempt < SUBMIT_ATTEMPTS) {
        await Bun.sleep(retryDelay(error, config.pollMs * attempt));
        continue;
      }
      if (unclear) error.details.hint = CHARGED_HINT;
      else if (isEdit && [400, 404, 405].includes(status)) {
        error.details.hint =
          'If this provider takes reference images as "image_urls", set "input_endpoint" to "generations" in the config file.';
      }
      throw error;
    }
  }
}

async function encodeForm(request: JsonObject) {
  const form = new FormData();
  const append = async (name: string, value: unknown) => {
    if (name === "image[]" || name === "mask") {
      for (const source of [value].flat()) {
        const bytes = await load(String(source));
        const format = detectFormat(bytes) ?? "png";
        form.append(name, new Blob([bytes], { type: `image/${format}` }), `input.${format}`);
      }
    } else if (isPlainObject(value)) {
      for (const [key, inner] of Object.entries(value)) {
        await append(`${name}[${key}]`, inner);
      }
    } else if (value !== null) {
      form.append(name, String(value));
    }
  };
  for (const [name, value] of Object.entries(request)) await append(name, value);
  return form;
}

// Collects image URLs and base64 data from the shapes that providers return:
// data[].b64_json, data[].url, data.result.images[].url[], and similar.
function findImages(value: unknown): string[] {
  if (typeof value === "string") {
    return /^(https?:|data:image\/)/i.test(value) ? [value] : [];
  }
  if (Array.isArray(value)) return value.flatMap(findImages);
  if (!isPlainObject(value)) return [];
  const text = value.b64_json;
  if (typeof text === "string" && text !== "") {
    return [text.startsWith("data:") ? text : `data:image/png;base64,${text}`];
  }
  return ["url", "image_url", "images", "result", "data", "output"]
    .map((key) => findImages(value[key]))
    .find((images) => images.length > 0) ?? [];
}

function findTaskId(response: JsonObject) {
  const task = unwrap(response);
  return [task.task_id, task.id, response.task_id, response.id].find(isName);
}

// Gateways put a task into `data`, sometimes as a list of one.
function unwrap(response: JsonObject): JsonObject {
  const [task] = [response.data].flat();
  return isPlainObject(task) ? task : response;
}

async function collect(
  config: Config,
  taskId: string,
  spec: SaveSpec & { timeoutMs: number },
) {
  try {
    const task = await waitForTask(config, taskId, spec.timeoutMs);
    await deliver(task, spec, taskId);
  } catch (error) {
    if (error instanceof ClientError) error.details.task_id = taskId;
    throw error;
  }
}

async function waitForTask(config: Config, taskId: string, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await Bun.sleep(config.pollMs);
    let response: JsonObject;
    try {
      response = await requestJson(config, `/tasks/${encodeURIComponent(taskId)}`);
    } catch (error) {
      if (error instanceof ClientError && error.details.transient) {
        await Bun.sleep(retryDelay(error, 0));
        continue;
      }
      throw error;
    }
    const task = unwrap(response);
    const status = String(task.status ?? task.state ?? "").toLowerCase();
    if (/^(completed|succeeded|success|done)$/.test(status)) return task;
    if (/^(failed|error|cancell?ed)$/.test(status)) {
      const error = readError(task.error);
      throw new ClientError(
        "generation_failed",
        isName(error.message) ? error.message : "The image could not be generated.",
        {
          reason: error.reason,
          hint: "Fix the cause before generating again.",
        },
      );
    }
  }
  throw new ClientError("timeout", "Stopped waiting for the image.", {
    hint: "The task may still finish. Collect it with the resume command instead of generating again.",
  });
}

// Saves the images of a finished response or task and prints the result.
async function deliver(result: JsonObject, spec: SaveSpec, taskId?: string) {
  const images = await Promise.all(findImages(result).map(load));
  let files: SavedFile[];
  try {
    files = await saveResults(images, spec);
  } catch (cause) {
    const error =
      cause instanceof ClientError
        ? cause
        : new ClientError("save_failed", messageOf(cause), { cause });
    // Without a task ID the paid result cannot be fetched again, so keep it.
    error.details.hint = taskId
      ? "The image is ready. Fix the cause and use the resume command."
      : `The original is in ${await keepOriginals(images)}. Fix the cause and use the convert command.`;
    throw error;
  }
  const warnings = files.flatMap((file) => file.warnings);
  printJson({
    status: "completed",
    task_id: taskId,
    cost_usd: result.cost,
    usage: result.cost === undefined ? result.usage : undefined,
    files: files.map(({ warnings: _, ...file }) => file),
    ...(warnings.length > 0 && { warnings }),
  });
}

async function keepOriginals(images: Uint8Array[]) {
  const directory = await mkdtemp(join(tmpdir(), "generate-image-"));
  for (const [index, bytes] of images.entries()) {
    const name = `${index + 1}.${detectFormat(bytes) ?? "bin"}`;
    await Bun.write(join(directory, name), bytes);
  }
  return directory;
}

function retryDelay(error: ClientError, fallback: number) {
  return Math.min((error.details.retryAfter ?? 0) * 1000 || fallback, 60_000);
}

async function requestJson(
  config: Config,
  path: string,
  options: { method?: string; body?: string | FormData; headers?: Record<string, string> } = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<JsonObject> {
  let response: Response | undefined;
  let body: unknown;
  try {
    response = await fetch(`${config.baseUrl}${path}`, {
      ...options,
      redirect: "error",
      headers: { ...options.headers, Authorization: `Bearer ${config.apiKey}` },
      timeout: false, // Bun's own limit is shorter than a slow image takes.
      signal: AbortSignal.timeout(timeoutMs),
    });
    const bytes = await readLimited(response);
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch (cause) {
    const status = response?.status ?? 0;
    const rejected = status >= 400 && status < 500 && status !== 408;
    throw new ClientError(
      "request_failed",
      status
        ? `Unreadable response (HTTP ${status}).`
        : `No response from the API: ${messageOf(cause)}`,
      {
        cause,
        http_status: status || undefined,
        transient: !rejected || status === 429,
        unclear: !rejected,
      },
    );
  }
  const result = isPlainObject(body) ? body : {};
  if (!response.ok || result.error || result.success === false) {
    const error = readError(result.error ?? result);
    const unclear = response.status === 408 || response.status >= 500;
    throw new ClientError(
      isName(error.code) ? error.code : "api_error",
      isName(error.message) ? error.message : `HTTP ${response.status}`,
      {
        http_status: response.status,
        param: error.param || undefined,
        transient: unclear || response.status === 429,
        unclear,
        retryAfter: Number(response.headers.get("retry-after")) || undefined,
      },
    );
  }
  return result;
}

// Providers report an error as an object or as plain text.
function readError(error: unknown): JsonObject {
  return isPlainObject(error) ? error : { message: error };
}

async function readLimited(response: Response) {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_RESPONSE_BYTES) throw new Error("The response is too large.");
    chunks.push(chunk);
  }
  return Bun.concatArrayBuffers(chunks, Infinity, true);
}

// ------------------------------------------------------------------- files

async function assertWritable(
  { path, force }: Pick<Output, "path" | "force">,
  count: number,
) {
  if (force) return;
  for (let index = 0; index < count; index += 1) {
    const file = numberedPath(path, index, count);
    if (await Bun.file(file).exists()) {
      throw new ClientError(
        "output_exists",
        `${file} already exists. Choose another --out or pass --force.`,
      );
    }
  }
}

function numberedPath(path: string, index: number, count: number) {
  if (count === 1) return path;
  const extension = extname(path);
  return join(
    dirname(path),
    `${basename(path, extension)}-${index + 1}${extension}`,
  );
}

async function saveResults(images: Uint8Array[], spec: SaveSpec) {
  // Nano Banana returns a PNG preview next to its SVG.
  const wanted =
    spec.output.format === "svg"
      ? images.filter((bytes) => detectFormat(bytes) === "svg")
      : images;
  if (wanted.length === 0) {
    throw new ClientError(
      "invalid_response",
      `The provider returned no ${spec.output.format} file.`,
    );
  }
  await assertWritable(spec.output, wanted.length);
  const files = [];
  for (const [index, bytes] of wanted.entries()) {
    const path = numberedPath(spec.output.path, index, wanted.length);
    files.push(await saveImage(bytes, path, spec));
  }
  return files;
}

// Reads image bytes from a data URL or an HTTPS URL.
async function load(source: string): Promise<Uint8Array> {
  if (source.startsWith("data:")) {
    return Uint8Array.fromBase64(source.slice(source.indexOf(",") + 1));
  }
  if (!isSecureUrl(source)) {
    throw new ClientError("download_failed", "The image URL is not HTTPS.", {
      url: source,
    });
  }
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(source, {
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await readLimited(response);
    } catch (cause) {
      if (attempt < 3) {
        await Bun.sleep(1000 * attempt);
        continue;
      }
      throw new ClientError(
        "download_failed",
        `Could not download the image: ${messageOf(cause)}`,
        { cause, url: source },
      );
    }
  }
}

async function saveImage(
  bytes: Uint8Array,
  path: string,
  { output, size, transparent }: SaveSpec,
): Promise<SavedFile> {
  const { format, pixelArt } = output;
  const warnings: string[] = [];
  const actual = detectFormat(bytes);
  if (isVectorOrGif(output)) {
    if (actual !== format) {
      throw new ClientError(
        "invalid_response",
        `Expected ${format} but received ${actual ?? "an unknown format"}.`,
      );
    }
    if (format === "svg") {
      const text = tidySvg(new TextDecoder().decode(bytes));
      bytes = new TextEncoder().encode(text);
      if (/<image\b/i.test(text)) {
        warnings.push(
          `${path} contains embedded bitmaps, so it is not fully vector. Use --model gpt for real vector shapes.`,
        );
      }
    }
    await Bun.write(path, bytes);
    const metadata =
      format === "gif" ? await new Bun.Image(bytes).metadata() : undefined;
    return {
      path,
      format,
      width: metadata?.width,
      height: metadata?.height,
      bytes: bytes.length,
      warnings,
    };
  }

  let image = new Bun.Image(bytes);
  let { width, height } = await image.metadata();
  let changed = actual !== format;
  if (size?.width && (size.width !== width || size.height !== height)) {
    if (Math.abs(width / height / size.ratio - 1) <= MAX_STRETCH) {
      ({ width, height } = size);
      image = image.resize(width, height, {
        filter: pixelArt ? "nearest" : "lanczos3",
      });
      changed = true;
    } else {
      warnings.push(
        `${path} is ${width}x${height}: that is another shape, so it was not resized to ${describe(size)}.`,
      );
    }
  }
  const pixels = transparent ? await readPixels(image) : undefined;
  if (pixels && (pixelArt ? hardenAlpha(pixels) : clearHaze(pixels))) {
    image = new Bun.Image(encodePng(pixels));
    changed = true;
  }
  const result = changed ? await encode(image, output).bytes() : bytes;
  await Bun.write(path, result);

  const alpha = transparent ? measureAlpha(pixels) : {};
  if (alpha.transparent_percent === 0) {
    warnings.push(
      `${path} has no transparent pixels. If a model made it, retry with another model.`,
    );
  }
  return { path, format, width, height, bytes: result.length, warnings, ...alpha };
}

function encode(image: Bun.Image, { format, pixelArt }: Output) {
  if (format === "jpeg") return image.jpeg({ quality: 85 });
  if (format === "webp") {
    return image.webp(pixelArt ? { lossless: true } : { quality: 85 });
  }
  return image.png();
}

// Nano Banana writes line breaks between tags as character references.
function tidySvg(text: string) {
  return text.replace(/>(?:\s|&#xA;)+</gi, ">\n<");
}

function detectFormat(bytes: Uint8Array): Format | undefined {
  const hex = bytes.subarray(0, 12).toHex();
  if (hex.startsWith("89504e470d0a1a0a")) return "png";
  if (hex.startsWith("ffd8ff")) return "jpeg";
  if (hex.startsWith("47494638")) return "gif";
  if (/^52494646.{8}57454250/.test(hex)) return "webp";
  const text = new TextDecoder().decode(bytes.subarray(0, 1024));
  if (/^\s*(<\?xml|<!--|<!DOCTYPE svg|<svg)/i.test(text)) return "svg";
  return undefined;
}

// Bun.Image does not expose pixels, so read them from its PNG output.
// Returns undefined for a pixel layout that Bun does not normally write.
async function readPixels(image: Bun.Image): Promise<Pixels | undefined> {
  const png = await image.png().bytes();
  const colorType = png[25];
  if (colorType !== 2 && colorType !== 6) return undefined; // Not RGB or RGBA.
  const channels = colorType === 2 ? 3 : 4;
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const idat: Uint8Array[] = [];
  for (let offset = 8; offset < png.length; ) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...png.subarray(offset + 4, offset + 8));
    if (type === "IDAT") idat.push(png.slice(offset + 8, offset + 8 + length));
    offset += length + 12;
  }
  const zlib = Bun.concatArrayBuffers(idat, Infinity, true);
  const packed = Bun.inflateSync(zlib.subarray(2, -4)); // Drop the zlib wrapper.
  const stride = width * channels;
  const data = new Uint8Array(width * height * 4).fill(255);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y += 1) {
    const start = y * (stride + 1);
    const row = packed.subarray(start + 1, start + 1 + stride);
    unfilter(packed[start], row, previous, channels);
    if (channels === 4) data.set(row, y * stride);
    else {
      for (let x = 0; x < width; x += 1) {
        data.set(row.subarray(x * 3, x * 3 + 3), (y * width + x) * 4);
      }
    }
    previous = row;
  }
  return { width, height, data };
}

function encodePng({ width, height, data }: Pixels) {
  const stride = width * 4;
  const rows = new Uint8Array((stride + 1) * height); // Filter 0 on every row.
  for (let y = 0; y < height; y += 1) {
    const row = data.subarray(y * stride, (y + 1) * stride);
    rows.set(row, y * (stride + 1) + 1);
  }
  const header = new DataView(new ArrayBuffer(13));
  header.setUint32(0, width);
  header.setUint32(4, height);
  header.setUint16(8, 0x0806); // 8 bits per channel, RGBA.
  const checksum = new DataView(new ArrayBuffer(4));
  checksum.setUint32(0, Bun.hash.adler32(rows));
  const zlib = [Uint8Array.of(0x78, 0x01), Bun.deflateSync(rows), checksum];
  return Bun.concatArrayBuffers(
    [
      Uint8Array.fromHex("89504e470d0a1a0a"),
      pngChunk("IHDR", [header]),
      pngChunk("IDAT", zlib),
      pngChunk("IEND", []),
    ],
    Infinity,
    true,
  );
}

function pngChunk(type: string, parts: (Uint8Array | DataView)[]) {
  const name = new TextEncoder().encode(type);
  const body = Bun.concatArrayBuffers([name, ...parts], Infinity, true);
  const length = new DataView(new ArrayBuffer(4));
  length.setUint32(0, body.length - 4);
  const crc = new DataView(new ArrayBuffer(4));
  crc.setUint32(0, Bun.hash.crc32(body));
  return Bun.concatArrayBuffers([length, body, crc], Infinity, true);
}

// Copies a rectangle. Pixels outside `limit` come out transparent.
function crop(
  source: Pixels,
  area: Box,
  limit: Box = { x: 0, y: 0, width: source.width, height: source.height },
): Pixels {
  const { width, height } = area;
  const data = new Uint8Array(width * height * 4);
  const left = Math.max(area.x, limit.x);
  const right = Math.min(area.x + width, limit.x + limit.width);
  for (let y = 0; y < height; y += 1) {
    const from = area.y + y;
    if (from < limit.y || from >= limit.y + limit.height) continue;
    const start = from * source.width;
    data.set(
      source.data.subarray((start + left) * 4, (start + right) * 4),
      (y * width + left - area.x) * 4,
    );
  }
  return { width, height, data };
}

// Models leave a few almost invisible pixels around pixel art.
function hardenAlpha({ data }: Pixels) {
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) data.fill(0, i, i + 4);
    else data[i + 3] = 255;
  }
  return true;
}

// Clears the faint haze that models leave where an image should be empty.
function clearHaze({ data }: Pixels) {
  let changed = false;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] > 0 && data[i + 3] < HAZE_ALPHA) {
      data.fill(0, i, i + 4);
      changed = true;
    }
  }
  return changed;
}

// content_box is the smallest rectangle around the visible pixels.
function measureAlpha(pixels: Pixels | undefined): AlphaReport {
  if (!pixels) return { transparent_percent: 0 };
  const { width, height, data } = pixels;
  let [clear, left, top, right, bottom] = [0, width, height, -1, -1];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] < HAZE_ALPHA) {
        clear += 1;
        continue;
      }
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  return {
    transparent_percent: Math.round((clear / (width * height)) * 100),
    ...(bottom >= 0 && clear > 0 && {
      content_box: {
        x: left,
        y: top,
        width: right - left + 1,
        height: bottom - top + 1,
      },
    }),
  };
}

function unfilter(
  filter: number,
  row: Uint8Array,
  above: Uint8Array,
  channels: number,
) {
  for (let x = 0; x < row.length; x += 1) {
    const a = x >= channels ? row[x - channels] : 0;
    const b = above[x];
    const c = x >= channels ? above[x - channels] : 0;
    if (filter === 1) row[x] += a;
    else if (filter === 2) row[x] += b;
    else if (filter === 3) row[x] += (a + b) >> 1;
    else if (filter === 4) {
      const [pa, pb, pc] = [b - c, a - c, a + b - 2 * c].map(Math.abs);
      row[x] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
    }
  }
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function printJson(value: unknown) {
  console.log(JSON.stringify(value, null, 2));
}

main().catch((error: unknown) => {
  const known = error instanceof ClientError;
  const { transient: _, unclear: __, retryAfter: ___, ...details }: ErrorDetails =
    known ? error.details : {};
  console.error(
    JSON.stringify(
      {
        error: {
          code: known ? error.code : "unexpected_error",
          message: messageOf(error),
          ...details,
        },
      },
      null,
      2,
    ),
  );
  process.exitCode = 1;
});
