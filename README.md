# Generate Image

A skill that lets AI coding assistants which cannot draw, such as Claude, make real images. When a game or a web page is missing art, the assistant picks a model, writes the prompt, generates the image, and saves the finished file into the project.

![Examples: a treasure chest, a pixel art fox mage, a pixel art potion, a vector logo, and a coffee shop hero photo](docs/images/examples.webp)

These images were made with models this skill supports, for about $0.02-0.04 each.

It works with OpenAI and with any gateway that offers an OpenAI-compatible Images API.

## Features

- **Game assets:** characters, items, icons, tiles, backgrounds, interface panels, pixel art, transparent sprites
- **Web assets:** hero photos, illustrations, social cards, logos, app icons
- **Matching sets:** draw several icons on one sheet, then cut it into separate files
- **Editing:** restyle, combine, extend, translate, or change part of an image, and keep a character the same across poses
- **Formats:** PNG, JPEG, WebP, animated GIF, SVG
- **Sizes:** any ratio or exact pixels, such as `1200x630` or `64x64`

It does not make video. For charts, diagrams, and simple icons, the assistant writes code instead.

## Install

You need [Bun](https://bun.com) 1.3.14 or newer. The installer also needs Node.js 22.20 or newer.

```bash
npx --yes skills@1.5.21 add https://github.com/go-sphere/image-skills \
  -g --agent claude-code --skill generate-image -y
```

For another assistant, replace `claude-code` with `codex` or `cursor`. To install from a local copy of this repository, use its path instead of the URL.

## Configure

Settings live in `~/.config/generate-image/config.json`. With an OpenAI key, this is enough:

```json
{
  "api_key": "YOUR_API_KEY"
}
```

### Example: APIMart

[APIMart](https://apimart.ai) offers GPT Image, Nano Banana, and Seedream with one key, which you can create on its [key page](https://apimart.ai/keys).

```json
{
  "base_url": "https://api.apimart.ai/v1",
  "api_key": "YOUR_API_KEY",
  "input_endpoint": "generations",
  "models": {
    "gpt": "gpt-image-2.6-flare",
    "sunburst": "gpt-image-2.6-sunburst",
    "banana": "gemini-nano-banana-3",
    "seedream": "seedream-5-5"
  }
}
```

APIMart answers with a task ID instead of an image. The client notices this and waits for the task.

### Fields

| Field | Meaning |
| --- | --- |
| `api_key` | Required |
| `base_url` | API address including the version. Default: `https://api.openai.com/v1` |
| `input_endpoint` | Where reference images go: `edits` (default) uploads files to `/images/edits`; `generations` sends `image_urls` to `/images/generations` |
| `model` | Default model. Default: `gpt` |
| `models` | Short names for the model IDs of your provider |

Keep the file private:

```bash
chmod 600 ~/.config/generate-image/config.json
```

To set up another gateway, see [Provider Setup](skills/generate-image/references/providers.md).

## Use

Describe what you need. You do not have to mention the skill or a model:

- This little game is all colored boxes. Replace the player, the coins, and the background with pixel art.
- Add a hero photo and a 1200x630 social card to this landing page. Leave room for the headline on the left.
- Draw blue, green, and purple potions in the style of `potion_red.png`, with transparent backgrounds.
- Paint a harbor in watercolor with Seedream.

## Models

If you do not name a model, the assistant chooses by purpose. These picks come from a small test in December 2026, with one or two tries per model and task:

| Purpose | Model | Why |
| --- | --- | --- |
| Default, painted sprites, UI art | GPT Image 2.6 Flare | Fast, spells text correctly |
| SVG | GPT Image 2.6 Flare | The only one of the three that always returned real vector shapes |
| Animated GIF | GPT Image 2.6 Flare | The only one of the three with GIF output |
| Finished art with a lot of text | GPT Image 2.6 Sunburst | Same price, more careful |
| Pixel art | Nano Banana 3 | Cleanest pixel grid |
| Editing one area, layers, above 4K | Nano Banana 3 | Leaves the rest of the image alone |
| Website photos | Nano Banana 3 or Seedream 5.5 | Follow composition instructions closely |
| Many images on a budget | Seedream 5.5 | About half the price, but misspells text |

Other image models work by ID.

## Guides

The assistant reads these by itself, and they are just as useful for writing prompts by hand:

- [Prompting](skills/generate-image/references/prompting.md): planning a set, prompt structure, shapes, fixing weak results
- [Game assets](skills/generate-image/references/game-assets.md): sprites, item sheets, pixel art, animation, tiles, panels
- [Web assets](skills/generate-image/references/web-assets.md): hero photos, illustrations, social cards, icons, logos
- [Editing](skills/generate-image/references/editing.md): combining, extending, translating, vectorizing
- [Models](skills/generate-image/references/models.md): limits and special features of each model

## Command Line

```bash
SCRIPTS=~/.claude/skills/generate-image/scripts
bun --config=$SCRIPTS/bunfig.toml --tsconfig-override=$SCRIPTS/tsconfig.runtime.json \
  $SCRIPTS/imagegen.ts generate \
  --prompt "Gold coin game pickup, chunky cartoon style, thick outline" \
  --transparent --size 128x128 --out coin.png
```

`--help` lists every command and option. Always pass both flags: they make Bun ignore the `bunfig.toml`, `.env`, and `tsconfig.json` of the current directory, so an untrusted project cannot run code or get at your key.

## Cost and Privacy

- Your provider charges for every image. The result shows the price, or the token usage if the provider reports no price.
- If a job is likely to cost more than $0.50, the assistant tells you the number of images and the estimate, and waits for your approval. The art for a small game or a web page usually costs $0.10-0.30.
- A request that may already have been charged is never repeated automatically.
- Prompts and reference images are sent to the provider you configured. The client does not upload them anywhere else.

## Development

```bash
bun install
bun run typecheck
bun test tests
```

The script is TypeScript that Bun runs directly, with no build step and no runtime dependencies. `bun install` is only needed for the type check. The tests use a local mock server, so they need no key and cost nothing. `evals/` has tasks for checking how well assistants use the skill.

## License

[MIT](LICENSE). This project started from [apimart-ai/apimart-skills](https://github.com/apimart-ai/apimart-skills) and keeps its copyright notice.
