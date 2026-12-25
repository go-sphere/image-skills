---
name: generate-image
description: Generate or edit images and save them as local files, for developers who build apps, websites, and games, using state-of-the-art image models (GPT Image 2.6, Nano Banana 3, Seedream 5.5). Gives models that cannot draw, such as Claude, a way to make real pictures, and has offline tools that cut sheets, join animation frames, check tile seams, and export app icons. Use whenever a project needs an image that does not exist yet - sprites, backgrounds, icons, illustrations, photos, logos - and would otherwise ship with placeholders, even if the user never says "generate an image", and also to edit, restyle, extend, or cut out an existing image. Recipe skills such as game-sprites, app-icons, or web-assets build on this one; read the matching one too. 生成图片、改图、修图、做开发素材、透明背景时使用。Not for charts, diagrams, screenshots, or video.
---

# Generate Image

One command sends a prompt to an image model, waits, and saves a finished file
at the size and format the project needs.

```bash
S=<skill-dir>/scripts
bun --config=$S/bunfig.toml --tsconfig-override=$S/tsconfig.runtime.json $S/imagegen.ts generate \
  --prompt "A treasure chest, slightly open, gold coins glowing inside, chunky hand-painted fantasy style, 3/4 view" \
  --transparent --size 512x512 --out assets/chest.png
```

Use absolute paths and keep both flags exactly as shown. They stop Bun from loading the
current project's `bunfig.toml`, `.env`, and `tsconfig.json`, which could run code or
expose the API key.

Settings and the API key come from `~/.config/generate-image/config.json`. If a command
reports `config_missing` or `api_key_required`, follow
[references/providers.md](references/providers.md) to help the user create the file.

A call takes about 15-60 seconds, and longer for SVG or 4k. Give the shell tool a
timeout of 10 minutes, and run independent images in parallel.

## Workflow

1. **Check that an image model is the right tool.** There is no video here: if the
   user wants a clip, say so and ask how to go on, instead of paying for stills they
   did not ask for. For the rest, look for existing assets first. Write simple icons,
   shapes, and gradients as SVG or CSS yourself, or use the project's icon library: that
   is free, sharper, and easier to restyle.
2. **Learn what the project needs:** art style, palette, the dimensions the code
   expects, and where assets live.
3. **Pick a model** from the table below. If the user names one, use it.
4. **Write the prompt.** Read [references/prompting.md](references/prompting.md) for
   planning a set and structuring a prompt, [references/editing.md](references/editing.md)
   to change an existing image, and the [recipe skill](#recipe-skills) for the job.
5. **Generate, then look at the file** with your image viewer, or a browser screenshot
   for SVG. Check the subject, spelling, edges, and any `warnings` in the output. Models
   do get things wrong, and the user should not be the one to find out. A transparent
   image that seems to have a glow or a dirty backdrop is usually fine: some viewers
   show the hidden color of clear pixels, so put it on a solid color before retrying.
6. **Wire it in** at its real size with alt text, and tell the user the file
   paths, the model, and the total cost.

## Recipe Skills

These skills know what a kind of asset needs: prompts that work, sizes, formats, and how to
put the files into the project. They are installed separately, so check your list of skills.

| Task | Skill |
| --- | --- |
| Characters, pixel art, animation, effects | `game-sprites` |
| Game backgrounds, parallax, tiles, platforms | `game-scenes` |
| Item icons, panels, buttons for games | `game-ui` |
| App icon for iOS, Android, Expo, or the web | `app-icons` |
| Splash, onboarding, empty states, store graphics | `app-screens` |
| Hero photos, social cards, logos, favicons | `web-assets` |

If the one you need is missing, go on with this skill, and tell the user once that it can be
added with `npx --yes skills@1.5.21 add https://github.com/go-sphere/image-skills -g --skill NAME`.

## Choose a Model

| Need | `--model` | Why |
| --- | --- | --- |
| Default, UI art, painted sprites | `gpt` | Fast, follows long prompts, spells text correctly |
| SVG logo or illustration | `gpt` | The only one that always returns real vector shapes |
| Animated GIF | `gpt` | The only one with GIF output |
| Final art with dense text or layout | `sunburst` | Same price as `gpt`, slower, more careful |
| Pixel art | `banana` | Cleanest pixel grid |
| Edit one area, keep the rest | `banana` | Supports `--mask`; leaves other pixels alone |
| Larger than 4k, or 4:1 and 8:1 strips | `banana` | Reaches 8k |
| Photos with room for a headline | `banana` or `seedream` | Follow composition instructions closely |
| Many images on a budget | `seedream` | About half the price; keep text out of the image |
| Wide banners, up to 16:1 | `seedream` | Accepts any pixel size |

Not every provider offers all of them. If `banana` or `seedream` reports
`model_not_configured`, use `gpt` instead, also for pixel art and photos.

Read [references/models.md](references/models.md) for limits, layer separation,
upscaling, web-grounded images, or any other model ID.

## Options

| Option | Notes |
| --- | --- |
| `--out PATH` | Extension sets the format: `.png` `.jpg` `.webp` `.gif` `.svg`. Prefer `.webp` for web photos and `.png` for sprites |
| `--model` | From the table above, or any other model ID. Default: `gpt`, unless the config file names another |
| `--size` | Ratio (`16:9`) or exact pixels (`1200x630`, `64x64`). Exact sizes are generated large and scaled down |
| `--resolution` | `1k` (default), `2k`, `4k`, `8k`. Raise it only when the display size needs it |
| `--transparent` | Real alpha channel in PNG, WebP, GIF, and SVG. For PNG and WebP the output reports `transparent_percent` and `content_box`, the rectangle the subject fills |
| `--pixel-art` | Scale without smoothing, make edges fully hard, and enlarge small `--ref` files. Use with a small `--size` |
| `--ref PATH` | Reference or image to edit. Repeat for several |
| `--mask PATH` | `banana` only. PNG the size of the first `--ref`: white is edited, black is kept |
| `--quality` | GPT only. `medium` (default) suits most assets. Use `high` for the first image of a set, full-screen art, and images with a lot of text; it costs about 20% more. `low` is for drafts |
| `--n 2` | Variations, saved as `name-1`, `name-2`. `seedream` makes one per call |
| `--frames 8 --frame-ms 120` | GIF only. Up to 16 frames at 512x512 |
| `--force` | Overwrite. Without it, existing files are safe |
| `--dry-run` | Show the request without sending it |

## Keep a Set Consistent

Separate calls drift in style. Generate one image first, with `--quality high` on
GPT since every other image copies it. Show it to the user if the style is open, then
pass it as `--ref` for the rest: "Same art style, palette, outline weight, and
lighting as the reference image. Subject: ...". This also keeps a character
recognizable across poses.

Poses fill their canvas differently even at the same size. Use `content_box` to
line up the feet and to set hitboxes, so characters do not float or jump between
frames. Line up the body sideways by eye, since a tail or an arm shifts the box.

Give several references in order and call them "Picture 1", "Picture 2" in the
prompt, saying what to take from each.

For a set of small items, draw 4-9 of them on one transparent sheet and cut it.
They match better than separate images and cost about as much as one. The sheet can
also be the `--ref` for a larger picture in the same style:

```bash
... imagegen.ts slice --in kit.png --grid 2x2 \
  --names shield,sword,map,lantern \
  --size 128x128 --out assets/icons
```

This centers every item and keeps their relative scale. For a clean cut, ask for "an exact
2x2 grid with equal cells and wide empty gaps, one object centered in each cell", name the
position of each object, and look at the sheet first.

## Offline Tools

These work on finished files. They need no key and cost nothing. `--help` lists all options.

| Command | Does |
| --- | --- |
| `slice --in kit.png --grid 2x2 --out DIR` | Cuts a sheet of separate objects into files |
| `sheet --in walk.gif --anchor feet --out walk.png` | Joins the frames of a GIF, or several `--frame` files, into a sprite sheet with a JSON atlas. `--anchor` stops sliding: `feet`, `center`, or `keep` for runs and jumps |
| `tile --in grass.png --preview grass-3x3.png` | Measures the seams of a repeating image. `--blend 12 --out PATH` hides them; `--axis x` is for scrolling backgrounds |
| `icons --foreground symbol.png --background "#3B2F8C" --out DIR` | Exports app icons for `--platforms ios,android,web,expo`; `--in` takes a finished square picture |
| `convert --in PATH --size WxH --out PATH` | Another size or format |

## Spending

Every image costs money. The output has the charge as `cost_usd`, or the token `usage`
if the provider reports no price; [references/providers.md](references/providers.md#openai)
shows how to convert it. A request for assets, or for a page or game that clearly
needs them, covers a normal set of images. Estimate the whole job first. If it is
likely to pass $0.50, tell the user the number of images and the estimate, and wait
for a yes, unless they already agreed to a budget.

| Image | About |
| --- | --- |
| `gpt` or `banana` at 1k, or a GIF | $0.03-0.04 |
| `banana` at 2k | $0.05 |
| `seedream` | $0.016 |
| SVG logo / SVG illustration | $0.06 / $0.15-0.20 |
| 4k, or 8k with `banana` | 3 times / 10 times the 1k price |
| `xhigh` or `max` quality | up to 5 times `medium` |

Retries count too. If the running total is about to pass $0.50, stop and ask. Fix a
weak prompt before retrying, and stop after two failed attempts to discuss it.

Some things need no new image: recolor an existing sprite, mirror it, or crop it
locally or in code. To get another size or format of a finished image, use
`convert --in PATH --out PATH --size WxH`, which works offline. Start from the largest
version, since enlarging a small file only blurs it.

## When Something Fails

Results go to stdout as JSON. Errors go to stderr as JSON with a `code`,
`message`, and often a `hint` to follow.

- **The output or error has a `task_id`** (`timeout`, `download_failed`, or an
  interrupted command that printed one): the image is already paid for. Collect it
  with `resume --task-id ID --out PATH`, repeating `--size`, `--transparent`, and
  `--pixel-art`, instead of generating again.
- **The hint says the request may have been charged:** tell the user before trying
  again. The client never repeats such a request by itself.
- **`save_failed` without a task ID:** the original image is in the folder named in
  the hint. Finish it with `convert`.
- **Any error about the config file:** see
  [references/providers.md](references/providers.md). Never ask for the key in chat or
  print it.
- **`generation_failed` with `content_policy_violation`:** rephrase or tell the
  user. Do not try to slip past the filter.
- **`bun` not found or `unsupported_bun_version`:** ask the user to install Bun
  1.3.14 or newer from https://bun.com.
