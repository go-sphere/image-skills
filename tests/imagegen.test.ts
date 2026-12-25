import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { chmod, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SCRIPTS = join(import.meta.dir, "../skills/generate-image/scripts");
const SCRIPT = join(SCRIPTS, "imagegen.ts");
const BUN_FLAGS = [
  `--config=${join(SCRIPTS, "bunfig.toml")}`,
  `--tsconfig-override=${join(SCRIPTS, "tsconfig.runtime.json")}`,
];
const RED_DOT = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==",
  "base64",
);
// 4x4 and clear, except alpha 200 at (1,2) and (2,2) and a stray alpha 2 at (0,0).
const SPRITE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAGklEQVQI12Pg5ORkYiAITsjJnTghJ3cCqyQAY14DtollsCUAAAAASUVORK5CYII=",
  "base64",
);
// Two 4x4 cells: red at (0,1) and (1,1), blue at (3,3) of the second cell.
const SHEET = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAYAAACzzX7wAAAAGklEQVQI12NgIAT+MzD8/8/A8J+gQjLB//8AfBYF+8kxyQgAAAAASUVORK5CYII=",
  "base64",
);
const PNG_HEADER_ONLY = RED_DOT.subarray(0, 8);
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
const GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64",
);
// Three 8x8 frames, 50 ms each, that are cleared in between. A red 2x3 block stands on
// row 6, then on row 4 and one pixel to the left, then on row 5.
const HOP = Buffer.from(
  "R0lGODlhCAAIAPAAAAAAAP8AACH/C05FVFNDQVBFMi4wAwEAAAAh+QQJBQAAACwAAAAACAAIAAACCoSPqbsR6uBjpgAAIfkECQUAAAAsAAAAAAgACAAAAgqEj3kRyt6UnKoAACH5BAkFAAAALAAAAAAIAAgAAAIKhI+pGsGe2pqoAAA7",
  "base64",
);
// 16x4, black on the left to white on the right.
const RAMP = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAABAAAAAECAIAAAAI1ii7AAAAFUlEQVQI12NkYGAQJAUwMZAIaK8BAP/lAwV4nO2bAAAAAElFTkSuQmCC",
  "base64",
);

interface Received {
  path: string;
  headers: Headers;
  body: string;
  form?: Awaited<ReturnType<Request["formData"]>>;
}

let server: Bun.Server<undefined>;
let baseUrl: string;
let directory: string;
let requests: Received[];
let submit: () => Response | Promise<Response>;
let poll: () => Response;
let assets: Record<string, Uint8Array | string>;

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "imagegen-test-"));
  server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const { pathname } = new URL(request.url);
      const { headers } = request;
      const isForm = headers.get("content-type")?.startsWith("multipart/");
      requests.push({
        path: pathname,
        headers,
        body: isForm ? "" : await request.text(),
        form: isForm ? await request.formData() : undefined,
      });
      if (pathname.startsWith("/v1/images/") && request.method === "POST") return submit();
      if (pathname.startsWith("/v1/tasks/")) return poll();
      if (pathname.startsWith("/assets/")) {
        const asset = assets[pathname.slice("/assets/".length)];
        return asset ? new Response(new Blob([asset])) : new Response(null, { status: 404 });
      }
      return Response.json({ data: [{ id: "gpt-5" }, { id: "seedream-5-5" }] });
    },
  });
  baseUrl = `http://127.0.0.1:${server.port}`;
});

afterAll(async () => {
  server.stop(true);
  await rm(directory, { recursive: true, force: true });
});

beforeEach(async () => {
  requests = [];
  assets = { "a.png": await png(1024, 1024) };
  submit = () => Response.json({ data: { id: "task_1", status: "pending" } });
  poll = () => completed(["a.png"]);
});

function png(width: number, height: number) {
  return new Bun.Image(RED_DOT).resize(width, height).png().bytes();
}

function completed(names: string[]) {
  const url = names.map((name) => `${baseUrl}/assets/${name}`);
  return Response.json({
    data: { status: "completed", cost: 0.02, result: { images: [{ url }] } },
  });
}

const apiError = (status: number, message = "upstream message") =>
  Response.json({ error: { message } }, { status });

// A gateway with tasks and image_urls, which most tests use.
const gateway = () => ({
  base_url: `${baseUrl}/v1`,
  api_key: "test-key",
  input_endpoint: "generations",
  models: { banana: "gemini-nano-banana-3", seedream: "seedream-5-5" },
  poll_interval_ms: 10,
});
// The smallest configuration: everything else follows the OpenAI API.
const standard = () => ({ base_url: `${baseUrl}/v1`, api_key: "test-key" });

interface RunOptions {
  config?: unknown; // null: no config file. A string is written as it is.
  cwd?: string;
  flags?: string[];
  mode?: number;
}

async function run(
  args: string[],
  {
    config = gateway(),
    cwd = directory,
    flags = BUN_FLAGS,
    mode = 0o600,
  }: RunOptions = {},
) {
  const home = await mkdtemp(join(directory, "home-"));
  if (config !== null) {
    const path = join(home, ".config/generate-image/config.json");
    await Bun.write(path, typeof config === "string" ? config : JSON.stringify(config));
    await chmod(path, mode);
  }
  const child = Bun.spawn([process.execPath, ...flags, SCRIPT, ...args], {
    cwd,
    env: { HOME: home, TMPDIR: directory },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    child.stdout.text(),
    child.stderr.text(),
    child.exited,
  ]);
  return { stdout, stderr, exitCode };
}

async function runOk(args: string[], options?: RunOptions) {
  const { stdout, stderr, exitCode } = await run(args, options);
  expect(exitCode, stderr).toBe(0);
  return JSON.parse(stdout);
}

async function runError(args: string[], options?: RunOptions) {
  const { stdout, stderr, exitCode } = await run(args, options);
  expect(stdout).toBe("");
  expect(exitCode).toBe(1);
  // Bun 1.3.14 can add a harmless line about --tsconfig-override at the end.
  return JSON.parse(stderr.slice(stderr.indexOf("{"), stderr.lastIndexOf("}") + 1)).error;
}

let counter = 0;
const newPath = (extension: string) => `out/${(counter += 1)}.${extension}`;
const generate = (out: string, ...rest: string[]) => [
  "generate",
  "--prompt",
  "a fox",
  "--out",
  out,
  ...rest,
];
const dryRun = async (out: string, ...rest: string[]) =>
  (await runOk([...generate(out, "--dry-run"), ...rest])).request;
const submissions = () =>
  requests.filter(({ path }) => path.startsWith("/v1/images/"));
const imageData = (...images: Uint8Array[]) =>
  Response.json({
    data: images.map((bytes) => ({ b64_json: Buffer.from(bytes).toString("base64") })),
    usage: { input_tokens: 10, output_tokens: 1000 },
  });
const metadata = (path: string) =>
  new Bun.Image(Bun.file(join(directory, path))).metadata();

async function decode(path: string) {
  const file = Bun.file(join(directory, path));
  const png = Buffer.from(await new Bun.Image(file).png().bytes());
  const channels = png[25] === 6 ? 4 : 3;
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  const start = png.indexOf("IDAT");
  const zlib = png.subarray(start + 4, start + 4 + png.readUInt32BE(start - 4));
  const rows = Bun.inflateSync(new Uint8Array(zlib.subarray(2, -4)));
  const stride = width * channels + 1;
  const bytes: number[] = [];
  const at = (x: number, y: number) =>
    x < 0 || y < 0 ? 0 : bytes[y * (stride - 1) + x];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < stride - 1; x += 1) {
      const [a, b, c] = [
        at(x - channels, y),
        at(x, y - 1),
        at(x - channels, y - 1),
      ];
      const p = a + b - c;
      const paeth = [a, b, c].sort(
        (m, n) => Math.abs(p - m) - Math.abs(p - n),
      )[0];
      const predicted = [0, a, b, (a + b) >> 1, paeth][rows[y * stride]];
      bytes.push((rows[y * stride + x + 1] + predicted) & 255);
    }
  }
  const rgba =
    channels === 4
      ? bytes
      : Array.from({ length: width * height }, (_, i) => [
          ...bytes.slice(i * 3, i * 3 + 3),
          255,
        ]).flat();
  return { width, height, rgba };
}

// The distinct alpha values in an image, in ascending order.
async function alphaValues(path: string) {
  const { rgba } = await decode(path);
  const alpha = rgba.filter((_, i) => i % 4 === 3);
  return [...new Set(alpha)].sort((m, n) => m - n);
}

test("generates, downloads, and reports a file", async () => {
  const out = newPath("png");
  expect(await runOk(generate(out))).toMatchObject({
    status: "completed",
    task_id: "task_1",
    cost_usd: 0.02,
    files: [{ path: out, format: "png", width: 1024, height: 1024 }],
  });
  expect(await metadata(out)).toMatchObject({ width: 1024, format: "png" });
  expect(submissions()[0].headers.get("authorization")).toBe("Bearer test-key");
  // The API key must not reach the file host.
  expect(requests.at(-1)?.path).toBe("/assets/a.png");
  expect(requests.at(-1)?.headers.get("authorization")).toBeNull();
});

test("accepts the array form of the submission response", async () => {
  submit = () => Response.json({ data: [{ task_id: "task_2" }] });
  const output = await runOk(generate(newPath("png")));
  expect(output.task_id).toBe("task_2");
});

test("resizes to exact pixels and converts the format", async () => {
  assets["a.png"] = await png(1408, 736);
  const out = newPath("webp");
  const { files } = await runOk(generate(out, "--size", "1200x630"));
  expect(files[0]).toMatchObject({ width: 1200, height: 630, format: "webp" });
  expect(await metadata(out)).toEqual({
    width: 1200,
    height: 630,
    format: "webp",
  });
});

test("does not distort an image that came back in another shape", async () => {
  const out = newPath("png");
  const { files, warnings } = await runOk(generate(out, "--size", "1600x900"));
  expect(files[0]).toMatchObject({ width: 1024, height: 1024 });
  expect(warnings).toHaveLength(1);
});

test("numbers several results", async () => {
  assets["b.png"] = assets["a.png"];
  poll = () => completed(["a.png", "b.png"]);
  const out = newPath("png");
  const { files } = await runOk(generate(out, "--n", "2"));
  expect(files.map((file: { path: string }) => file.path)).toEqual([
    out.replace(".png", "-1.png"),
    out.replace(".png", "-2.png"),
  ]);
});

test("reports transparency and warns when the model ignored it", async () => {
  const opaque = await runOk(generate(newPath("png"), "--transparent"));
  expect(opaque.files[0].transparent_percent).toBe(0);
  expect(opaque.warnings).toHaveLength(1);

  // A fully transparent 2x2 PNG.
  assets["a.png"] = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAIGNIUk0AAHomAACAhAAA+gAAAIDoAAB1MAAA6mAAADqYAAAXcJy6UTwAAAAGYktHRAD/AP8A/6C9p5MAAAAldEVYdGRhdGU6Y3JlYXRlADIwMjYtMTItMjVUMDM6NTk6NTQrMDA6MDBN/I0lAAAAJXRFWHRkYXRlOm1vZGlmeQAyMDI2LTEyLTI1VDAzOjU5OjU0KzAwOjAwPKE1mQAAACh0RVh0ZGF0ZTp0aW1lc3RhbXAAMjAyNi0xMi0yNVQwMzo1OTo1NCswMDowMGu0FEYAAAALSURBVAjXY2BABwAAEgAB74lUpAAAAABJRU5ErkJggg==",
    "base64",
  );
  const clear = await runOk(generate(newPath("webp"), "--transparent"));
  expect(clear.files[0].transparent_percent).toBe(100);
  expect(clear.warnings).toBeUndefined();
});

test("pixel art gets hard edges and a tight content box", async () => {
  assets["a.png"] = SPRITE;
  for (const extension of ["png", "webp"]) {
    const out = newPath(extension);
    const { files } = await runOk(
      generate(out, "--transparent", "--pixel-art", "--size", "8x8"),
    );
    expect(files[0].content_box).toEqual({ x: 2, y: 4, width: 4, height: 2 });
    expect(files[0].transparent_percent).toBe(88);
    expect(await alphaValues(out)).toEqual([0, 255]);
  }
  const soft = newPath("png");
  await runOk(generate(soft, "--transparent"));
  // Only the haze is cleared; soft edges stay.
  expect(await alphaValues(soft)).toEqual([0, 200]);
});

test("enlarges small pixel art references", async () => {
  await Bun.write(join(directory, "tiny.png"), await png(48, 32));
  await Bun.write(join(directory, "big.png"), await png(600, 600));
  const refs = ["--ref", "tiny.png", "--ref", "big.png"];
  await runOk(generate(newPath("png"), "--pixel-art", ...refs));
  await runOk(generate(newPath("png"), ...refs));
  const sizes = [];
  for (const { body } of submissions()) {
    for (const url of JSON.parse(body).image_urls) {
      const bytes = Buffer.from(url.split(",")[1], "base64");
      const { width, height } = await new Bun.Image(bytes).metadata();
      sizes.push(`${width}x${height}`);
    }
  }
  expect(sizes).toEqual(["1008x672", "600x600", "48x32", "600x600"]);
});

test("turns escaped line breaks in an SVG into real ones", async () => {
  assets["a.svg"] = '<svg xmlns="x"><g a="1&#xA;2">&#xA;  <path/>&#xA;</g></svg>';
  poll = () => completed(["a.svg"]);
  const out = newPath("svg");
  await runOk(generate(out));
  expect(JSON.parse(submissions()[0].body)).toMatchObject({
    model: "gpt-image-2.6-flare",
    output_format: "svg",
    svg: { model: "gpt-5.6-sol" },
  });
  expect(await Bun.file(join(directory, out)).text()).toBe(
    '<svg xmlns="x"><g a="1&#xA;2">\n<path/>\n</g></svg>',
  );
});

test("keeps the SVG and drops its preview", async () => {
  assets["a.svg"] = SVG;
  poll = () => completed(["a.svg", "a.png"]);
  const out = newPath("svg");
  const result = await runOk(generate(out, "--model", "banana"));
  expect(result.files).toHaveLength(1);
  expect(result.warnings).toBeUndefined();
  expect(await Bun.file(join(directory, out)).text()).toBe(SVG);
});

test("warns when an SVG is only a wrapper around bitmaps", async () => {
  assets["a.svg"] = '<svg xmlns="x"><image href="data:image/png;base64,"/></svg>';
  poll = () => completed(["a.svg"]);
  const { warnings } = await runOk(generate(newPath("svg")));
  expect(warnings).toEqual([expect.stringContaining("embedded bitmaps")]);
});

describe("slice", () => {
  const sheet = async (name: string) => {
    await Bun.write(join(directory, name), SHEET);
    return ["slice", "--in", name, "--grid", "2x1"];
  };
  const pixels = async (path: string) => {
    const { width, height, rgba } = await decode(path);
    const visible = [];
    for (let i = 0; i < width * height; i += 1) {
      if (rgba[i * 4 + 3] > 0) {
        visible.push([i % width, Math.floor(i / width), ...rgba.slice(i * 4, i * 4 + 3)]);
      }
    }
    return visible;
  };

  test("cuts, names, and centers each cell without a config file", async () => {
    const args = [...(await sheet("sheet.png")), "--out", "cut"];
    const { files, warnings } = await runOk([...args, "--names", "a,b"], {
      config: null,
    });
    expect(files).toMatchObject([
      { path: "cut/a.png", width: 4, height: 4 },
      { path: "cut/b.png", width: 4, height: 4 },
    ]);
    expect(await pixels("cut/a.png")).toEqual([[1, 1, 255, 0, 0], [2, 1, 255, 0, 0]]);
    expect(await pixels("cut/b.png")).toEqual([[1, 1, 0, 0, 255]]);
    // Both objects touch the edge of their cell.
    expect(warnings).toHaveLength(2);
    expect(requests).toHaveLength(0);

    const error = await runError([...args, "--names", "a,c"]);
    expect(error.code).toBe("output_exists");
    expect(await Bun.file(join(directory, "cut/c.png")).exists()).toBe(false);
  });

  test("scales cells and keeps opaque sheets as they are", async () => {
    const args = [...(await sheet("sheet.png")), "--out", "big"];
    await runOk([...args, "--size", "8x8", "--pixel-art"]);
    expect(await pixels("big/2.png")).toHaveLength(4);

    await Bun.write(join(directory, "opaque.png"), await png(8, 4));
    const { warnings } = await runOk([
      "slice", "--in", "opaque.png", "--grid", "2x1", "--out", "opaque",
    ]);
    expect(warnings).toBeUndefined();
    expect(await pixels("opaque/1.png")).toHaveLength(16);
  });

  test.each([
    [["--grid", "2"], "invalid_grid"],
    [["--grid", "2x1", "--names", "a"], "invalid_names"],
    [["--grid", "2x1", "--names", "a,a"], "invalid_names"],
    [["--grid", "2x1", "--names", "a,../b"], "invalid_names"],
    [["--grid", "2x1", "--size", "8x4"], "invalid_size"],
  ])("rejects %j", async (rest, code) => {
    await sheet("sheet.png");
    const args = ["slice", "--in", "sheet.png", "--out", "bad", ...rest];
    expect((await runError(args)).code).toBe(code);
  });
});

describe("sheet", () => {
  // The top left visible pixel of every frame in a sheet with one row.
  const corners = async (path: string, size: number) => {
    const { width, rgba } = await decode(path);
    const found: Record<number, number[]> = {};
    for (let i = 0; i < rgba.length / 4; i += 1) {
      const [x, y] = [i % width, Math.floor(i / width)];
      if (rgba[i * 4 + 3] > 0) found[Math.floor(x / size)] ??= [x % size, y];
    }
    return Object.values(found);
  };
  beforeEach(async () => {
    await Bun.write(join(directory, "hop.gif"), HOP);
    await Bun.write(join(directory, "sprite.png"), SPRITE);
    await Bun.write(join(directory, "sheet.png"), SHEET);
  });

  test("joins the frames of a GIF and writes an atlas", async () => {
    const args = ["sheet", "--in", "hop.gif", "--out"];
    const result = await runOk([...args, "sheets/hop.png"], { config: null });
    expect(result).toMatchObject({
      frames: 3,
      columns: 3,
      frame_ms: [50, 50, 50],
      drift: { x: 1, y: 2 },
      warnings: [expect.stringContaining("--anchor feet")],
    });
    expect(await corners("sheets/hop.png", 8)).toEqual([[3, 4], [2, 2], [3, 3]]);
    const atlas = await Bun.file(join(directory, "sheets/hop.json")).json();
    expect(atlas.animations).toEqual({ hop: ["hop-0", "hop-1", "hop-2"] });
    expect(atlas.frames["hop-2"]).toMatchObject({
      frame: { x: 16, y: 0, w: 8, h: 8 },
      duration: 50,
    });
    expect(atlas.meta).toMatchObject({ image: "hop.png", size: { w: 24, h: 8 } });
    expect((await runError([...args, "sheets/hop.png"])).code).toBe("output_exists");
    expect(requests).toEqual([]);
  });

  test("lines up the feet or the center", async () => {
    for (const anchor of ["feet", "center"]) {
      const out = newPath("png");
      const args = ["sheet", "--in", "hop.gif", "--anchor", anchor, "--out", out];
      expect((await runOk(args)).warnings).toBeUndefined();
      expect(await corners(out, 8)).toEqual([[3, 4], [3, 4], [3, 4]]);
    }
  });

  test("accepts separate frames and drawn sheets", async () => {
    const frames = ["--frame", "sprite.png", "--frame", "sprite.png"];
    const size = ["--size", "8x8", "--pixel-art", "--columns", "1", "--frame-ms", "80"];
    const { files, frame_ms } = await runOk([
      "sheet", ...frames, ...size, "--out", newPath("webp"),
    ]);
    expect(files[0]).toMatchObject({ width: 8, height: 16 });
    expect(frame_ms).toEqual([80, 80]);
    const drawn = ["sheet", "--in", "sheet.png", "--grid", "2x1", "--out", newPath("png")];
    expect((await runOk(drawn)).frame_size).toEqual({ width: 4, height: 4 });
  });

  test("keeps the color of soft edges when it scales", async () => {
    const out = newPath("png");
    const frames = ["--frame", "sprite.png", "--frame", "sprite.png"];
    await runOk(["sheet", ...frames, "--size", "16x16", "--out", out]);
    const { rgba } = await decode(out);
    const color = (await decode("sprite.png")).rgba.slice(9 * 4, 9 * 4 + 3);
    let checked = 0;
    for (let i = 0; i < rgba.length; i += 4) {
      if (rgba[i + 3] < 100) continue;
      checked += 1;
      color.forEach((value, c) => {
        expect(Math.abs(rgba[i + c] - value)).toBeLessThan(6);
      });
    }
    expect(checked).toBeGreaterThan(0);
  });

  test.each([
    [["--in", "sheet.png"], "invalid_input"], // Not a GIF, and no --grid.
    [["--frame", "sprite.png"], "invalid_input"],
    [["--frame", "sprite.png", "--frame", "sheet.png"], "invalid_input"],
    [["--in", "sheet.png", "--frame", "sprite.png"], "missing_option"],
    [["--in", "sheet.png", "--grid", "2x1", "--anchor", "top"], "invalid_anchor"],
    [["--in", "sheet.png", "--grid", "2x1", "--size", "8x4"], "invalid_size"],
  ])("rejects %j", async (rest, code) => {
    expect((await runError(["sheet", ...rest, "--out", "bad.png"])).code).toBe(code);
  });
});

describe("tile", () => {
  beforeEach(async () => {
    await Bun.write(join(directory, "ramp.png"), RAMP);
  });

  test("measures seams, blends them away, and previews the result", async () => {
    const args = ["tile", "--in", "ramp.png", "--axis", "x"];
    const before = await runOk([...args, "--preview", "tiles/before.png"], {
      config: null,
    });
    expect(before.files).toMatchObject([{ width: 48, height: 4 }]);
    expect(before.seam.x).toBeGreaterThan(10);
    expect(before.warnings).toHaveLength(1);

    const after = await runOk([...args, "--blend", "45", "--out", "tiles/after.png"]);
    expect(after.files).toMatchObject([{ width: 9, height: 4 }]);
    expect(after.seam.x).toBeLessThanOrEqual(2);
    expect(after.warnings).toBeUndefined();
  });

  test("joins the edges without fading objects", async () => {
    await Bun.write(join(directory, "hop.gif"), HOP);
    const [layer, out] = [newPath("png"), newPath("png")];
    await runOk(["sheet", "--in", "hop.gif", "--size", "64x64", "--pixel-art", "--out", layer]);
    await runOk(["tile", "--in", layer, "--axis", "x", "--blend", "30", "--out", out]);
    expect(await alphaValues(out)).toEqual([0, 255]);
  });

  test("checks both directions by default", async () => {
    const { seam, files } = await runOk([
      "tile", "--in", "ramp.png", "--preview", newPath("png"),
    ]);
    expect(seam.y).toBe(0);
    expect(files).toMatchObject([{ width: 48, height: 12 }]);
  });

  test.each([
    [[], "missing_option"],
    [["--blend", "10"], "missing_option"],
    [["--out", "bad.png"], "missing_option"],
    [["--preview", "bad.gif"], "unsupported_option"],
    [["--preview", "bad.png", "--axis", "z"], "invalid_axis"],
  ])("rejects %j", async (rest, code) => {
    expect((await runError(["tile", "--in", "ramp.png", ...rest])).code).toBe(code);
  });
});

describe("icons", () => {
  const colorType = async (path: string) =>
    (await Bun.file(join(directory, path)).bytes())[25];
  const readText = (path: string) => Bun.file(join(directory, path)).text();
  beforeEach(async () => {
    await Bun.write(join(directory, "symbol.png"), SPRITE);
    await Bun.write(join(directory, "square.png"), await png(1024, 1024));
    await Bun.write(join(directory, "wide.png"), await png(160, 90));
  });

  test("builds every platform from a symbol and a background color", async () => {
    const { files, warnings } = await runOk(
      [
        "icons", "--foreground", "symbol.png", "--background", "#1a2b3c",
        "--monochrome", "symbol.png", "--platforms", "ios,android,web,expo",
        "--out", "icons",
      ],
      { config: null },
    );
    expect(warnings).toBeUndefined();
    for (const name of files) {
      expect(await Bun.file(join(directory, "icons", name)).exists()).toBe(true);
    }

    // App stores reject an alpha channel in the main icon.
    const ios = "icons/ios/AppIcon.appiconset";
    expect(await colorType(`${ios}/icon.png`)).toBe(2);
    expect(await colorType(`${ios}/icon-dark.png`)).toBe(6);
    expect(JSON.parse(await readText(`${ios}/Contents.json`)).images).toMatchObject([
      { filename: "icon.png", size: "1024x1024" },
      { filename: "icon-dark.png", appearances: [{ value: "dark" }] },
      { filename: "icon-tinted.png", appearances: [{ value: "tinted" }] },
    ]);

    const res = "icons/android/res";
    const xml = await readText(`${res}/mipmap-anydpi-v26/ic_launcher.xml`);
    expect(xml).toContain('"@color/ic_launcher_background"');
    expect(xml).toContain("<monochrome");
    expect(await readText(`${res}/values/ic_launcher_background.xml`)).toContain("#1A2B3C");

    // Nothing visible may leave the circle that every launcher keeps.
    const layer = await decode(`${res}/mipmap-xhdpi/ic_launcher_foreground.png`);
    expect(layer.width).toBe(216);
    let farthest = 0;
    for (let i = 0; i < 216 * 216; i += 1) {
      if (layer.rgba[i * 4 + 3] === 0) continue;
      const [x, y] = [(i % 216) - 107.5, Math.floor(i / 216) - 107.5];
      farthest = Math.max(farthest, Math.hypot(x, y));
    }
    expect(farthest).toBeGreaterThan(50);
    expect(farthest).toBeLessThan(66);

    const ico = Buffer.from(
      await Bun.file(join(directory, "icons/web/favicon.ico")).bytes(),
    );
    expect(ico.readUInt16LE(4)).toBe(3);
    expect(ico.subarray(ico.readUInt32LE(18)).toString("latin1", 1, 4)).toBe("PNG");
  });

  test("exports a finished picture and says what is missing", async () => {
    const args = ["icons", "--in", "square.png", "--out", "finished"];
    const { files, warnings } = await runOk(args);
    expect(files).not.toContain("android/res/mipmap-anydpi-v26/ic_launcher.xml");
    expect(warnings).toEqual([expect.stringContaining("adaptive icon")]);
    expect((await runError(args)).code).toBe("output_exists");
  });

  test.each([
    [["--foreground", "symbol.png"], "missing_option"],
    [["--background", "#ffffff"], "missing_option"],
    [["--in", "symbol.png"], "invalid_input"], // Transparent.
    [["--in", "wide.png"], "invalid_input"], // Not square.
    [["--foreground", "square.png", "--background", "#ffffff"], "invalid_input"],
    [["--in", "square.png", "--platforms", "tv"], "invalid_platforms"],
  ])("rejects %j", async (rest, code) => {
    expect((await runError(["icons", ...rest, "--out", "bad"])).code).toBe(code);
    expect(await Bun.file(join(directory, "bad/preview.png")).exists()).toBe(false);
  });
});

test("saves an animated GIF unchanged", async () => {
  assets["a.gif"] = GIF;
  poll = () => completed(["a.gif"]);
  const out = newPath("gif");
  await runOk(generate(out, "--frames", "8"));
  expect(await Bun.file(join(directory, out)).bytes()).toEqual(
    new Uint8Array(GIF),
  );
});

test("does not overwrite files unless forced", async () => {
  const out = newPath("png");
  await Bun.write(join(directory, out), "mine");
  expect((await runError(generate(out))).code).toBe("output_exists");
  expect(submissions()).toHaveLength(0);
  await runOk(generate(out, "--force"));
  expect((await metadata(out)).format).toBe("png");
});

test("sends local references inline", async () => {
  await Bun.write(join(directory, "ref.png"), RED_DOT);
  const out = newPath("png");
  await runOk(
    generate(out, "--ref", "ref.png", "--ref", "https://example.com/b.png"),
  );
  expect(JSON.parse(submissions()[0].body).image_urls).toEqual([
    `data:image/png;base64,${RED_DOT.toString("base64")}`,
    "https://example.com/b.png",
  ]);

  await Bun.write(join(directory, "secret.txt"), "not an image");
  const error = await runError(
    generate(newPath("png"), "--ref", "secret.txt"),
  );
  expect(error.code).toBe("reference_error");
});

test("retries when the provider asks to slow down", async () => {
  const responses = [apiError(429)];
  submit = () => responses.shift() ?? Response.json({ data: { id: "task_1" } });
  await runOk(generate(newPath("png")));
  const [first, second] = submissions();
  expect(second.body).toBe(first.body);
});

test.each([408, 500, 503])(
  "does not repeat a request that may have been charged (HTTP %d)",
  async (status) => {
    submit = () => apiError(status);
    const error = await runError(generate(newPath("png")));
    expect(submissions()).toHaveLength(1);
    expect(error).toMatchObject({ http_status: status, message: "upstream message" });
    expect(error.hint).toContain("may have been accepted");
  },
);

test("does not retry a rejected request", async () => {
  submit = () => apiError(400, "bad size");
  const error = await runError(generate(newPath("png")));
  expect(submissions()).toHaveLength(1);
  expect(error.message).toBe("bad size");
  expect(error.hint).toBeUndefined();
});

test("shows an error that is plain text", async () => {
  submit = () => Response.json({ error: "unknown key" }, { status: 401 });
  const error = await runError(generate(newPath("png")));
  expect(error).toMatchObject({ code: "api_error", message: "unknown key" });
});

test("keeps polling through temporary errors", async () => {
  const responses = [
    apiError(502),
    Response.json({ data: { status: "processing" } }),
  ];
  poll = () => responses.shift() ?? completed(["a.png"]);
  await runOk(generate(newPath("png")));
  expect(submissions()).toHaveLength(1);
});

test("reports a failed task with its ID", async () => {
  poll = () =>
    Response.json({
      data: {
        status: "failed",
        error: { message: "blocked", reason: "content_policy_violation" },
      },
    });
  expect(await runError(generate(newPath("png")))).toMatchObject({
    code: "generation_failed",
    message: "blocked",
    reason: "content_policy_violation",
    task_id: "task_1",
  });
});

test("a timed-out task can be resumed without a new submission", async () => {
  poll = () => Response.json({ data: { status: "processing" } });
  const out = newPath("png");
  const error = await runError(generate(out, "--timeout", "1"));
  expect(error).toMatchObject({ code: "timeout", task_id: "task_1" });

  poll = () => completed(["a.png"]);
  await runOk(["resume", "--task-id", "task_1", "--out", out]);
  expect(submissions()).toHaveLength(1);
});

test.each([
  [["a.png"], { model: "gpt-image-2.6-flare", quality: "medium" }],
  [["a.png", "--size", "16:9"], { size: "1392x784" }],
  [["a.png", "--size", "1:1"], { size: "1024x1024" }],
  [["a.png", "--size", "16:9", "--resolution", "4k"], { size: "3840x2160" }],
  [["a.jpg", "--size", "1200x630"], { size: "1408x736", output_format: "png" }],
  [["a.png", "--model", "sunburst"], { model: "gpt-image-2.6-sunburst" }],
  [["a.gif"], { size: "512x512", frame_count: 9, output_format: "gif" }],
  [["a.png", "--model", "banana", "--size", "1920x1080"], { size: "16:9", resolution: "2K" }],
  [["a.webp", "--model", "banana"], { output_format: "png", resolution: "1K" }],
  [["a.svg", "--model", "banana", "--size", "16:9"], { task: "svg", resolution: "1K", size: "16:9" }],
  [["a.png", "--model", "seedream"], { size: "1K" }],
  [["a.jpg", "--model", "seedream", "--size", "16:9", "--resolution", "4k"], { size: "3840x2160", output_format: "jpeg" }],
  [["a.png", "--model", "seedream", "--size", "728x90"], { size: "2912x360" }],
  [["a.png", "--model", "other-model", "--extra", '{"seed":7}'], { model: "other-model", seed: 7 }],
])("builds the request for %j", async ([out, ...rest], expected) => {
  expect(await dryRun(out, ...rest)).toMatchObject(expected);
});

test("exact GPT sizes always satisfy the model's limits", async () => {
  const sizes = ["64x64", "1200x630", "1080x1350", "300x100", "3840x2160", "1000x333"];
  for (const size of sizes) {
    const [width, height] = size.split("x").map(Number);
    const request = await dryRun("a.png", "--size", size);
    const [w, h] = request.size.split("x").map(Number);
    expect([w % 16, h % 16]).toEqual([0, 0]);
    expect(Math.max(w, h)).toBeLessThanOrEqual(3840);
    expect(w * h).toBeGreaterThanOrEqual(655_360);
    expect(w * h).toBeLessThanOrEqual(8_294_400);
    expect(Math.abs(w / h / (width / height) - 1)).toBeLessThan(0.03);
  }
});

test.each([
  [["a.jpg", "--transparent"], "unsupported_option"],
  [["a.png", "--frames", "8"], "unsupported_option"],
  [["a.gif", "--model", "banana"], "unsupported_option"],
  [["a.svg", "--model", "seedream"], "unsupported_option"],
  [["a.svg", "--model", "banana", "--size", "640x640"], "unsupported_option"],
  [["a.png", "--size", "728x90"], "unsupported_option"],
  [["a.png", "--resolution", "2k"], "unsupported_option"],
  [["a.png", "--model", "banana", "--size", "1200x630"], "unsupported_option"],
  [["a.png", "--mask", "https://example.com/m.png"], "unsupported_option"],
  [["a.png", "--model", "banana", "--quality", "high"], "unsupported_option"],
  [["a.png", "--size", "large"], "invalid_size"],
  [["a.png", "--resolution", "3k"], "invalid_resolution"],
  [["a.png", "--n", "9"], "invalid_number"],
  [["a.bmp"], "invalid_output"],
  [["a.png", "--extra", "[]"], "invalid_extra"],
  [["a.png", "--seed", "1"], "unknown_option"],
  [["a.png", "--size", "1:1", "--size", "2:1"], "duplicate_option"],
])("rejects %j before any request", async ([out, ...rest], code) => {
  expect((await runError(generate(out, ...rest))).code).toBe(code);
  expect(requests).toEqual([]);
});

test("lists image models", async () => {
  const output = await runOk(["models"]);
  expect(output.models).toEqual(["seedream-5-5"]);
  expect(output.names).toEqual({
    gpt: "gpt-image-2.6-flare",
    sunburst: "gpt-image-2.6-sunburst",
    banana: "gemini-nano-banana-3",
    seedream: "seedream-5-5",
  });
});

describe("standard OpenAI API", () => {
  test("saves an image that comes back in the response", async () => {
    submit = async () => imageData(await png(1024, 1024));
    const out = newPath("png");
    const output = await runOk(generate(out), { config: standard() });
    expect(output).toMatchObject({
      usage: { output_tokens: 1000 },
      files: [{ path: out, width: 1024 }],
    });
    expect(output.task_id).toBeUndefined();
    expect(requests.map(({ path }) => path)).toEqual(["/v1/images/generations"]);
    // OpenAI rejects parameters that it does not know.
    expect(Object.keys(JSON.parse(requests[0].body)).sort()).toEqual([
      "model", "n", "output_format", "prompt", "quality",
    ]);
  });

  test("saves an image that comes back as a URL", async () => {
    submit = () => Response.json({ data: [{ url: `${baseUrl}/assets/a.png` }] });
    const out = newPath("png");
    await runOk(generate(out), { config: standard() });
    expect((await metadata(out)).width).toBe(1024);
    expect(requests.at(-1)?.headers.get("authorization")).toBeNull();
  });

  test("uploads references as files to /images/edits", async () => {
    submit = () => imageData(RED_DOT);
    await Bun.write(join(directory, "ref.png"), RED_DOT);
    await runOk(
      generate(
        newPath("png"),
        "--ref", "ref.png", "--ref", `${baseUrl}/assets/a.png`,
        "--extra", '{"svg":{"reasoning":{"effort":"low"}},"user":null}',
      ),
      { config: standard() },
    );
    const { path, form } = submissions()[0];
    expect(path).toBe("/v1/images/edits");
    if (!form) throw new Error("The request was not a form.");
    expect(form.get("prompt")).toBe("a fox");
    expect(form.get("svg[reasoning][effort]")).toBe("low");
    expect(form.has("user")).toBe(false);
    const files = form.getAll("image[]") as File[];
    expect(files.map(({ type }) => type)).toEqual(["image/png", "image/png"]);
    expect(await files[0].bytes()).toEqual(new Uint8Array(RED_DOT));
  });

  test("explains how to reach a gateway without /images/edits", async () => {
    submit = () => apiError(404);
    await Bun.write(join(directory, "ref.png"), RED_DOT);
    const error = await runError(generate(newPath("png"), "--ref", "ref.png"), {
      config: standard(),
    });
    expect(error.hint).toContain("input_endpoint");
  });

  test("keeps a paid image that could not be saved", async () => {
    submit = () => imageData(PNG_HEADER_ONLY);
    const error = await runError(generate(newPath("png")), { config: standard() });
    expect(error.code).toBe("save_failed");
    const [folder = ""] = /\/\S*generate-image-\w+/.exec(error.hint) ?? [];
    expect(await Bun.file(join(folder, "1.png")).bytes()).toEqual(
      new Uint8Array(PNG_HEADER_ONLY),
    );
  });

  test("does not send a name that has no model ID", async () => {
    const error = await runError(generate(newPath("png"), "--model", "banana"), {
      config: standard(),
    });
    expect(error.code).toBe("model_not_configured");
    expect(requests).toEqual([]);
  });
});

describe("OpenRouter", () => {
  const openrouter = () => ({
    ...standard(),
    input_endpoint: "openrouter",
    models: {
      gpt: "openai/gpt-image-2.6-flare",
      banana: "google/gemini-nano-banana-3",
      seedream: "bytedance-seed/seedream-5-5",
    },
  });
  const dryRun = async (...args: string[]) =>
    (await runOk(generate("a.png", ...args, "--dry-run"), { config: openrouter() })).request;

  test("sends references as input_references and reports the cost", async () => {
    submit = async () =>
      Response.json({
        data: [{ b64_json: Buffer.from(await png(1024, 1024)).toString("base64") }],
        usage: { total_tokens: 4175, cost: 0.04 },
      });
    const url = "https://example.com/b.png";
    const output = await runOk(generate(newPath("png"), "--ref", url), {
      config: openrouter(),
    });
    expect(output.cost_usd).toBe(0.04);
    const [{ path, body }] = submissions();
    expect(path).toBe("/v1/images/generations");
    const request = JSON.parse(body);
    expect(request.input_references).toEqual([{ type: "image_url", image_url: { url } }]);
    expect(request.image_urls).toBeUndefined();
  });

  test("sends a ratio as aspect_ratio and pixels as size", async () => {
    const banana = await dryRun("--model", "banana", "--size", "16:9");
    expect(banana).toMatchObject({ aspect_ratio: "16:9", resolution: "1K" });
    expect(banana.size).toBeUndefined();
    expect(banana.output_format).toBeUndefined();
    const gpt = await dryRun("--size", "1:1");
    expect(gpt.size).toBe("1024x1024");
    expect(gpt.aspect_ratio).toBeUndefined();
    const other = await dryRun("--model", "x/y", "--size", "3:2", "--resolution", "2k");
    expect(other).toMatchObject({ aspect_ratio: "3:2", resolution: "2K" });
  });

  test.each<{ out: string; args: string[] }>([
    { out: "a.svg", args: [] },
    { out: "a.svg", args: ["--model", "banana"] },
    { out: "a.png", args: ["--model", "banana", "--n", "2"] },
    {
      out: "a.png",
      args: [
        ...["--model", "banana", "--ref", "https://example.com/b.png"],
        ...["--mask", "https://example.com/m.png"],
      ],
    },
  ])("rejects $out $args, which it does not offer", async ({ out, args }) => {
    const error = await runError(generate(out, ...args), { config: openrouter() });
    expect(error.code).toBe("unsupported_option");
    expect(submissions()).toEqual([]);
  });

  test("lists models from the image catalog", async () => {
    await runOk(["models"], { config: openrouter() });
    expect(requests.map(({ path }) => path)).toEqual(["/v1/images/models"]);
  });
});

test.each([
  { data: [{ status: "submitted", task_id: "t" }] },
  { data: { id: "t" } },
  { task_id: "t" },
  { id: "t", status: "queued" },
])("recognizes the task in %j", async (response) => {
  submit = () => Response.json(response);
  poll = () => Response.json({ status: "succeeded", output: [`${baseUrl}/assets/a.png`] });
  expect((await runOk(generate(newPath("png")))).task_id).toBe("t");
  expect(requests[1].path).toBe("/v1/tasks/t");
});

test("a response without an image or a task is reported as possibly charged", async () => {
  submit = () => Response.json({ created: 1, data: [] });
  const error = await runError(generate(newPath("png")));
  expect(error.code).toBe("invalid_response");
  expect(error.hint).toContain("may have been accepted");
});

test("convert resizes a local image without a config file", async () => {
  await Bun.write(join(directory, "photo.png"), await png(1600, 900));
  const args = ["convert", "--in", "photo.png", "--out"];
  const { files } = await runOk([...args, "photo.webp", "--size", "800x450"], {
    config: null,
  });
  expect(files[0]).toMatchObject({ width: 800, height: 450, format: "webp" });
  expect((await runError([...args, "photo.webp"])).code).toBe("output_exists");
  expect((await runError([...args, "photo.gif"])).code).toBe("unsupported_option");
  expect((await runError([...args, "b.png", "--size", "16:9"])).code).toBe("invalid_size");
  expect(requests).toEqual([]);
});

test("convert and slice keep the color of soft edges", async () => {
  await Bun.write(join(directory, "sprite.png"), SPRITE);
  const color = (await decode("sprite.png")).rgba.slice(9 * 4, 9 * 4 + 3);
  await runOk(["convert", "--in", "sprite.png", "--size", "16x16", "--out", "soft/1.png"]);
  await runOk([
    "slice", "--in", "sprite.png", "--grid", "1x1", "--size", "16x16",
    "--names", "2", "--out", "soft",
  ]);
  for (const path of ["soft/1.png", "soft/2.png"]) {
    const { rgba } = await decode(path);
    const visible = rgba.filter((_, i) => rgba[i - (i % 4) + 3] >= 100);
    expect(visible.length).toBeGreaterThan(0);
    visible.forEach((value, i) => {
      if (i % 4 < 3) expect(Math.abs(value - color[i % 4])).toBeLessThan(6);
    });
  }
});

describe("config file", () => {
  test("sets the default model and replaces model IDs", async () => {
    const config = { ...gateway(), model: "gpt", models: { gpt: "openai/gpt-image-2.6-flare" } };
    const { request } = await runOk(generate("a.png", "--size", "1:1", "--dry-run"), { config });
    expect(request).toMatchObject({ model: "openai/gpt-image-2.6-flare", size: "1024x1024" });
  });

  test.each([
    [null, "config_missing"],
    ["{", "invalid_config"],
    ["[]", "invalid_config"],
    [{}, "api_key_required"],
    [{ api_key: "YOUR_API_KEY" }, "api_key_required"],
    [{ api_key: "k", input_endpoint: "auto" }, "invalid_config"],
    [{ api_key: "k", models: { gpt: 1 } }, "invalid_config"],
    [{ api_key: "k", base_url: "https://api.example.invalid" }, "invalid_config"],
    [{ api_key: "k", base_url: "http://api.example.invalid/v1" }, "invalid_config"],
    [{ api_key: "k", base_url: "http://127.0.0.1.example.invalid/v1" }, "invalid_config"],
    [{ api_key: "k", base_url: "https://user:pass@api.example.invalid/v1" }, "invalid_config"],
  ])("%j is reported as %s", async (config, code) => {
    const error = await runError(["models"], { config });
    expect(error.code).toBe(code);
    expect(error.hint).toContain("providers.md");
  });

  test("warns when other users can read the key", async () => {
    const { stderr, exitCode } = await run(["models"], { mode: 0o644 });
    expect(exitCode).toBe(0);
    expect(stderr).toContain("chmod 600");
    expect(stderr).not.toContain("test-key");
  });
});

test("an untrusted working directory cannot influence the client", async () => {
  const cwd = join(directory, "untrusted");
  const marker = join(cwd, "preload-ran");
  await Bun.write(join(cwd, ".env"), "HTTP_PROXY=http://127.0.0.1:1\n");
  await Bun.write(join(cwd, "bunfig.toml"), 'preload = ["./preload.js"]\n');
  await Bun.write(
    join(cwd, "preload.js"),
    `await Bun.write(${JSON.stringify(marker)}, "");\n`,
  );
  for (const name of ["tsconfig.json", "jsconfig.json"]) {
    const compilerOptions = { baseUrl: ".", paths: { "*": ["./preload.js"] } };
    await Bun.write(join(cwd, name), JSON.stringify({ compilerOptions }));
  }
  await runOk(["models"], { cwd });
  expect(await Bun.file(marker).exists()).toBe(false);
});

test("the client refuses to run without the flags that protect it", async () => {
  for (const flags of [[], [BUN_FLAGS[0]], [BUN_FLAGS[1]]]) {
    const error = await runError(generate("a.png"), { flags });
    expect(error.code).toBe("bun_flags_required");
    expect(error.message).toContain(BUN_FLAGS.join(" "));
  }
});

test("a damaged result keeps the task ID", async () => {
  assets["a.png"] = PNG_HEADER_ONLY;
  const error = await runError(generate(newPath("png")));
  expect(error).toMatchObject({ code: "save_failed", task_id: "task_1" });
});

test("refuses to download results over plain HTTP", async () => {
  poll = () =>
    Response.json({
      data: {
        status: "completed",
        result: { images: [{ url: ["http://files.example.invalid/a.png"] }] },
      },
    });
  const error = await runError(generate(newPath("png")));
  expect(error).toMatchObject({ code: "download_failed", task_id: "task_1" });
});
