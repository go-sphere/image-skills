---
name: game-scenes
description: Recipes for everything behind and under the characters of a 2D game - full backgrounds, parallax layers that scroll without a visible seam, seamless ground textures, terrain transitions for tilemaps, and platform strips. Use when a level, map, battle, or title screen needs a background, when a texture shows seams or a scrolling background jumps, or when flat colored ground should become real art. 游戏背景、视差滚动、地图地块、无缝纹理、关卡场景时使用。Needs the generate-image skill. Not for characters (game-sprites) or interface art (game-ui).
---

# Game Scenes

## Before You Start

This skill holds recipes. The `generate-image` skill makes the pictures: read it first for
the full command, the choice of model, and the spending rules. `imagegen` below stands for
that command.

If it is not installed, ask the user to run
`npx --yes skills@1.5.21 add https://github.com/go-sphere/image-skills -g --skill generate-image`.
With another image tool, the prompts and sizes here still work, but the `imagegen`
commands do not.

## Plan

Read the game code first: screen size, camera movement, tile size, and pixel scale. If
characters exist already, pass one as `--ref` for the palette and the outline, and say "do
not draw the character".

The picture is only decoration. Collision, exits, and spawn points stay in the code, so do
not paint anything into a background that looks like a platform or a wall.

## One Background

Options: `--size 16:9 --resolution 2k --quality high --out background.webp`

> Side-scrolling game background, [place], [style], layered depth, softer and less
> contrast than the foreground, calm lower third where characters stand, no characters, no
> platforms, no text

Use `1k` if the game draws at 1280 px or less. For pixel art use `--model banana
--pixel-art` with the size of the screen divided by the pixel scale. If phones crop the
sides, keep everything important in the middle.

## Parallax Layers

Give everything in the scene to exactly one layer before you generate:

| Layer | Content | Speed | Transparent |
| --- | --- | --- | --- |
| Sky | sky, clouds, sun | 0-0.1 | no |
| Far | mountains, skyline | 0.2-0.3 | yes |
| Middle | trees, houses | 0.5-0.6 | yes |
| Ground | platforms and characters, not part of the background | 1 | |
| Front, optional | a few leaves or posts | 1.2-1.5 | yes |

Two or three layers are enough for most games. Drawing one flat picture several times at
different speeds does not give depth.

**From one picture**, with `banana`: make the whole scene first, then split it with layer
decomposition (see `references/models.md` of `generate-image`). The layers fit together, but
what was hidden behind the front ones is invented.

**Layer by layer**, with any model: make the sky, then pass it as `--ref` for each other
layer with `--transparent` and the same `--size`:

> Only the [far mountain range] for the scene in the reference image, same palette, light,
> and style. A continuous band from the left edge to the right edge that fills the lower
> [half] of the picture down to the bottom edge, everything above it is transparent. No sky,
> no clouds, no ground, no trees

Name the height, or the band comes back very low and most of the picture is empty.

### Make it loop

A layer that scrolls has to meet itself. Check, and blend the edges if it does not:

```bash
imagegen tile --in work/far.png --axis x --preview work/far-3x.png
imagegen tile --in work/far.png --axis x --blend 12 --out assets/far.png --preview work/far-3x.png
```

Both work offline. The result is narrower by the blended part, so read its width from the
output and use that in the code. Look at the preview even if `seam` is low, because a
ridge that ends higher than it starts affects few pixels.

`--blend` overlaps both edges and joins them along the line where they differ least, so houses
and trees stay whole. If it still cuts through something, try 20 or 30, which gives it more
room, or draw every second copy mirrored.

## Ground Textures

Options: `--size 1:1`

> Seamless tileable texture of [short grass], [style], top-down orthographic view, even flat
> lighting, uniform detail density, no focal point, no border, no vignette

```bash
imagegen tile --in work/grass.png --blend 12 --out work/grass-tile.png --preview work/grass-3x3.png
imagegen convert --in work/grass-tile.png --size 256x256 --out assets/grass.png
```

`seam` compares the step at the edge with the steps inside the picture: about 1 is seamless,
above 2 can be visible. Models often come close, so look at the first preview and use the
picture as it is if you see no line. In the 3x3 preview also look for spots that repeat, such
as one bright flower. Cover those later with loose decoration sprites.

Skip `--blend` for pixel art, because it mixes colors. Mirror tiles instead, or fix the
edge pixels by hand.

## Terrain Transitions

Do not ask a model for a finished sheet of edge and corner tiles. It does not keep to the
grid, and the pieces do not meet. Make them in code from seamless textures:

1. Make one texture per terrain, from the same `--ref`.
2. Shift the drawn grid by half a tile against the map. Every drawn tile then touches four
   map cells, one per corner, which gives 16 combinations.
3. For each combination, draw the lower terrain, then the upper one through a mask that
   covers its corners, with rounded edges. All masks must cross the tile border at its
   middle, or neighbors will not meet.
4. Add a darker line or a lighter rim along the mask to give the edge some height.

Render the 16 tiles once into a tileset image. If the engine has its own terrain system,
arrange them the way that system expects.

Trees, rocks, and buildings are separate transparent sprites on top. Make them as one set
with the `slice` recipe in `generate-image`.

## Platforms

Options: `--transparent --size 1200x400`, or for pixel art
`--model banana --transparent --pixel-art --size 256x64`

> Side-view platformer ground strip, one straight band from the left edge to the right
> edge, flat level [grass] on top, [earth with small stones] below, uniform detail

The band often comes back with empty space around it and an outline underneath. Draw only
the part inside `content_box`, without the bottom few pixels. If a seam shows, mirror every
second piece. For platforms with ends, draw the left end, repeat the middle, and mirror the
left end for the right.

## Check

- Characters and pickups stand out from the background everywhere in the level.
- Scroll through at least two full widths of every layer: no jump, no gap, no ghost.
- Zoom and resize the window: no empty strip appears at the edges.
- Backgrounds are `.webp`, and all of them together stay within a few megabytes.
