---
name: game-sprites
description: Recipes for game characters, creatures, props, pixel art, and visual effects - transparent sprites, one character in several poses, walk, run, idle, and attack cycles, sprite sheets with a JSON atlas, explosions and hit effects - and how to load them in Phaser, PixiJS, Godot, Unity, or a plain canvas. Use when a game needs a character, enemy, pickup, or animation, when colored boxes should become real art, or when animation frames jitter or slide. 游戏角色、精灵图、序列帧、像素画、角色动画、特效时使用。Needs the generate-image skill. Not for backgrounds and tiles (game-scenes) or icons and panels (game-ui).
---

# Game Sprites

## Before You Start

This skill holds recipes. The `generate-image` skill makes the pictures: read it first for
the full command, the choice of model, and the spending rules. `imagegen` below stands for
that command.

If it is not installed, ask the user to run
`npx --yes skills@1.5.21 add https://github.com/go-sphere/image-skills -g --skill generate-image`.
With another image tool, the prompts and sizes here still work, but the `imagegen`
commands do not.

## Plan

Read the game code first and write down what it fixes: size on screen, view (side, top-down,
3/4), which way characters face, and where the art is drawn from (top left, or feet).

1. **Make one master per character:** a neutral pose, whole body, transparent. Use
   `--quality high`, since every other picture copies it. Show it to the user if the style
   is open.
2. **Derive everything from the master** with `--ref`: poses, animations, effects, and the
   next character. Never derive from a derived picture, because errors add up.
3. **Try one animation in the game** before you make the rest.

## Still Sprites

Options: `--transparent --size 512x512`

> A [subject] game sprite, [style], [side / 3/4 / top-down] view, facing right, single
> isolated object, centered with padding, even lighting, no ground, no shadow, no text

The engine draws the shadow. For a small change of color, such as a blue version of a red
slime, shift the hue locally instead, and only for pixels of the old color. Generate when
the shape changes.

Detail turns muddy below about 128 px. For tiny sprites ask for bold flat shapes and few
details.

Models confuse left and right. Generate one direction and flip it in code.

## Pixel Art

Options: `--model banana --transparent --size 64x64 --pixel-art`

> Pixel art [subject], 32x32 pixel grid, crisp hard edges, limited 16-color palette, single
> character, full body, facing right

The result imitates a pixel grid and may not align with it perfectly. Look at it at its
final size.

To match an existing sprite, pass it as `--ref`, ask for "the same pixel size and position
on the canvas as the reference", and leave out the grid size.

Give every asset in a scene the same pixel scale. If the game draws at 2x, set each
`--size`, including the background, to half of its size on screen. Draw without smoothing:
`image-rendering: pixelated` in CSS, `pixelArt: true` in Phaser, the Nearest filter in
Godot, and Point in Unity.

## Poses

> Same character, proportions, palette, and outline as the reference image. Now [casting a
> spell, arms raised]. Same scale and view angle, whole body inside the picture.

Make one file per pose. Poses fill the canvas differently, so line up the feet with the
reported `content_box`, or join them with `imagegen sheet --anchor feet`.

For a top-down game, make down, up, and right from the master, one call each, and flip
right for left.

## Animation

Let the model draw a short GIF from the master, then turn it into a sheet. The frames
connect better than separate pictures, and eight of them cost about as much as one.

```bash
imagegen generate --ref fox.png --transparent --frames 8 --frame-ms 100 --out work/fox-run.gif \
  --prompt "The character from the reference image runs in place, side view facing right, fixed camera, constant size, feet land on the same invisible ground line, whole body inside the picture, the last frame flows back into the first"
imagegen sheet --in work/fox-run.gif --anchor keep --size 128x128 --out assets/fox-run.png
```

The second command works offline and writes `fox-run.png` and the atlas `fox-run.json`.

| Action | Frames | `--frame-ms` | `--anchor` | Describe |
| --- | --- | --- | --- | --- |
| Idle | 4-6 | 150-200 | `feet` | breathes gently, feet do not move |
| Walk | 8 | 100-120 | `feet` | walks in place, legs pass each other |
| Run | 8 | 70-100 | `keep` | runs in place, legs stretched, then gathered |
| Attack | 6-8 | 60-80 | `feet` | winds up, strikes, returns to the first pose |
| Jump | 6 | 80-100 | `keep` | crouches, stretches, lands |
| Spin, pickup | 8 | 80-100 | `center` | one full turn |

- **In place:** the game moves the character, so the picture must not.
- **Same scale everywhere:** use the same master and the same `--size` for all actions of a
  character. `sheet` scales the whole canvas and never crops, so the sizes match.
- **`keep` or `feet`:** a run has moments with both feet in the air, and so has a jump. There
  `feet` pulls the whole body down and makes the head bob. Use `feet` only when one foot is
  always on the ground. `drift` in the output is how far the lowest point moves. Judge by the
  head: across the sheet it should stay level or move smoothly.
- **Pixel art:** add `--pixel-art` to both commands.

Look at the sheet before you use it. Every frame should show the same character with the
same number of limbs, the legs should alternate, and no two neighbors should be equal. The
last frame often repeats the first one, which makes the loop stutter. Leave a repeated or
bad frame out of the animation in the code. If several are bad, change the prompt and
generate again.

If the GIF keeps failing, draw the frames separately from the master and name the leg
positions: "contact pose, legs stretched wide apart", "passing pose, feet together under
the hips". A plain "next frame" usually returns the same pose. Join them with
`imagegen sheet --frame a.png --frame b.png --anchor feet`.

Use code instead of frames for bobbing, flashing, squash and stretch, and rotation.

## Effects

Options: `--transparent --frames 8 --frame-ms 60 --out work/explosion.gif`, then
`imagegen sheet --in work/explosion.gif --out assets/explosion.png`

> Cartoon explosion game effect, starts as a small bright flash, grows into a round cloud,
> breaks up into a few smoke puffs, nearly empty at the end, fixed camera, centered, no
> ground, no text

GIF pixels are either clear or solid, which suits cartoon and pixel effects. For a soft
glow, ask for "on a pure black background", leave out `--transparent`, and draw the sheet
with additive blending. `sheet` then warns about the missing transparency, which is fine.

Sparks, dust, and trails are cheaper as particles: one small soft sprite and code.

## Load It

The atlas is TexturePacker JSON (hash). Frames are named `fox-run-0`, `fox-run-1`, and so on.

| Target | How |
| --- | --- |
| Phaser | `load.atlas("fox-run", "fox-run.png", "fox-run.json")`, then `anims.generateFrameNames("fox-run", { prefix: "fox-run-", start: 0, end: 7 })` |
| PixiJS | `const sheet = await Assets.load("fox-run.json")`, then `new AnimatedSprite(sheet.animations["fox-run"])` |
| Godot | `AnimatedSprite2D`: new SpriteFrames, then "Add frames from a Sprite Sheet"; or set Hframes on a `Sprite2D` |
| Unity | Sprite Mode Multiple, then slice by cell size, pivot Bottom |
| Canvas | `drawImage(image, frame * w, 0, w, h, x, y, w, h)` |

The output lists `frame_size`, `columns`, and `frame_ms`. Keep the GIF, but outside the
shipped assets.

## Check

- The sprite reads at its real size on the real background, and shows no fringe there.
- The feet touch the ground line in every state, and nothing jumps when the state changes.
- The hitbox follows the body, not the canvas.
