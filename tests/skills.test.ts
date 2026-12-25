import { describe, expect, test } from "bun:test";
import { basename, dirname, join, relative } from "node:path";

const ROOT = join(import.meta.dir, "../skills");
const ENTRY = "generate-image";
const files = [...new Bun.Glob("**/SKILL.md").scanSync(ROOT)].sort();
const folders = files.map((file) => dirname(file));
const names = folders.map((folder) => basename(folder));
const read = (...path: string[]) => Bun.file(join(ROOT, ...path)).text();

// Installing puts every skill into one flat folder, without its category.
test("names are unique", () => {
  expect(names).toContain(ENTRY);
  expect(new Set(names).size).toBe(names.length);
});

test("the entry skill and the README list every recipe skill", async () => {
  const lists = [await read(ENTRY, "SKILL.md"), await read("../README.md")];
  for (const name of names.filter((name) => name !== ENTRY)) {
    for (const list of lists) expect(list).toContain(`\`${name}\``);
  }
});

// The installer groups skills by these plugins and lists a missing one without a group.
test("every skill is in exactly one marketplace group", async () => {
  const { plugins } = await Bun.file(join(ROOT, "../.claude-plugin/marketplace.json")).json();
  const listed = plugins.flatMap((plugin: { skills: string[] }) => plugin.skills);
  expect(listed.sort()).toEqual(folders.map((folder) => `./skills/${folder}`).sort());
});

describe.each(folders)("%s", (folder) => {
  test("has valid front matter", async () => {
    const text = await read(folder, "SKILL.md");
    const [, header] = /^---\n(.*?)\n---\n/s.exec(text) ?? [];
    const { name, description } = Bun.YAML.parse(header) as Record<string, string>;
    expect(name).toBe(basename(folder));
    expect(description.length).toBeGreaterThan(100);
    expect(description.length).toBeLessThanOrEqual(1024);
    expect(await Bun.file(join(ROOT, folder, "agents/openai.yaml")).exists()).toBe(true);
  });

  test("links only to its own files", async () => {
    for (const file of new Bun.Glob("**/*.md").scanSync(join(ROOT, folder))) {
      const text = await read(folder, file);
      for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
        if (/^https?:/.test(target)) continue;
        const [path, anchor] = target.split("#");
        const linked = path ? join(folder, dirname(file), path) : join(folder, file);
        expect(relative(folder, linked), target).not.toStartWith("..");
        const content = await read(linked);
        if (!anchor) continue;
        const headings = [...content.matchAll(/^#+ (.+)$/gm)].map(([, heading]) =>
          heading.toLowerCase().replace(/[^\p{L}\p{N} -]/gu, "").replaceAll(" ", "-"),
        );
        expect(headings, target).toContain(anchor);
      }
    }
  });

  test("uses only options that exist", async () => {
    const script = await read(ENTRY, "scripts/imagegen.ts");
    const help = script.slice(script.indexOf("function printHelp"));
    const known = new Set(help.slice(0, help.indexOf("\n}\n")).match(/--[a-z][a-z-]*/g));
    const text = (await read(folder, "SKILL.md")).replace(/npx .*/g, "");
    const used = text.match(/(?<![\w-])--[a-z][a-z-]*/g) ?? [];
    expect(used.filter((option) => !known.has(option) && option !== "--help")).toEqual([]);
  });
});
