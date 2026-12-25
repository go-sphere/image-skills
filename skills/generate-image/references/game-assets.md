# Game Assets

Read [prompting.md](prompting.md) first for the general structure of a prompt.

## Contents

Sprites and items; Item sets; Pixel art; Characters in several poses; Animated GIF;
Tiles and textures; Platformer ground; Backgrounds and parallax; Interface panels

## Sprites and items

Options: `--transparent --size 512x512`

> A [subject] game sprite, [style], [side / 3/4 / top-down] view, single isolated
> object, centered with padding, even lighting, no text

Leave out the ground and shadow so the engine can draw its own.

For a small change of color, such as a blue version of a red potion, shift the hue
locally instead. Limit it to the pixels of the old color so outlines and other
parts stay as they are. Generate when the shape or content changes.

Detail turns muddy below about 128 px. For tiny sprites ask for bold flat shapes
and few details.

Models confuse left and right. Generate one direction and flip it in code.

## Item sets

Options: `--transparent --quality high --size 1:1 --out kit.png`, then `slice`

> Set of four game inventory icons in one image, arranged in an exact 2x2 grid with
> equal cells and wide empty gaps, one object centered in each cell. Top left: [a].
> Top right: [b]. Bottom left: [c]. Bottom right: [d]. Same [style], outline, and
> lighting. No grid lines, no text, no shadow

Name the position of each object. Match the sheet to the grid so the cells are
square: `--grid` is columns x rows, so 3x2 needs `--size 3:2`. Keep to 3x3 at most,
look at the sheet before cutting it, and follow the `slice` warnings about objects
that touch a cell edge. Keep the uncut sheet out of the shipped assets.
Characters in several poses are better as separate files, as described below.

## Pixel art

Options: `--model banana --transparent --size 64x64 --pixel-art`

> Pixel art [subject], 32x32 pixel grid, crisp hard edges, limited 16-color
> palette, single character, full body, facing right

The result imitates a pixel grid and may not align with it perfectly. Look at it
at its final size, and set `image-rendering: pixelated` in the browser.

To match an existing sprite, pass it as `--ref`, ask for "the same pixel size and
position on the canvas as the reference", and leave out the grid size.

Give every asset in a scene the same pixel scale. If the game draws at 2x, set each
`--size`, including the background, to half of its size on screen.

## Characters in several poses

Make one neutral pose first, then use it for each pose:

> Same character, proportions, palette, and outline as the reference image. Now
> [running / casting a spell]. Same scale and view angle.

For a walk, run, or idle cycle, make one GIF from the neutral pose and split it into
frames (see [Animated GIF](#animated-gif)). Eight frames cost less than one or two
separate poses, and the motion connects.

If you do draw the frames separately, name the leg positions: "contact pose, legs
stretched wide apart" and "passing pose, feet together under the hips, legs not
spread". A plain "next frame" usually returns the same pose again.

One file per pose is more dependable than asking for a sprite sheet, because
models do not keep frames on an exact grid. Assemble the sheet in code.

## Animated GIF

Options: `--transparent --frames 8 --frame-ms 100 --out coin.gif`

> Spinning gold coin game pickup, cartoon style, one full rotation, fixed camera,
> constant size, the last frame flows back into the first

Pass an existing sprite as `--ref` to animate that character. Browsers play the GIF
directly. For a game engine, split it into frames with
`magick coin.gif -coalesce -strip frames/%02d.png` and play them at the same
`--frame-ms`. GIF transparency is on or off, so edges are hard.

Use CSS or engine animation for simple movement of a still image.

## Tiles and textures

Options: `--size 1:1`

> Seamless tileable texture of [material], top-down orthographic view, even flat
> lighting, uniform detail density, no focal point, no border, no vignette

Tile it 2x2 and check the seams before using it. Large distinctive features make
the repetition obvious.

## Platformer ground

Options: `--transparent --size 1200x400`, or for pixel art
`--model banana --transparent --pixel-art --size 256x64`

> Side-view platformer ground strip, one straight band from the left edge to the
> right edge, flat level [grass] on top, [earth with small stones] below, uniform
> detail

The band often comes back with empty space around it and an outline underneath.
Draw only the part inside `content_box`, without the bottom few pixels. If a seam
shows, mirror every second tile.

## Backgrounds and parallax

> Wide side-scrolling game background, [place], layered depth, low contrast in
> the lower third where characters stand, no characters, no text

For separate layers, see layer decomposition in
[models.md](models.md#nano-banana-3).

## Interface panels

Options: `--transparent --size 512x512`

> Fantasy RPG user interface panel, empty square frame of [carved dark oak with small
> iron corner brackets], plain flat [parchment] center, corners identical, straight
> edges of even thickness with no ornaments in the middle of any side, front view, no
> text

A panel like this stretches to any size as a nine-slice image: the corners stay as they
are and only the plain edges and the center stretch. In CSS, with a cut just inside the
corner brackets:

```css
border: 36px solid transparent;
border-image: url(panel.png) 110 fill stretch;
```

Game engines have the same feature. Count the empty margin around the frame as part of
the cut: `content_box` shows how wide it is. Write labels in code.
