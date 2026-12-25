---
name: game-ui
description: Recipes for the interface art of a game - matching sets of inventory, skill, and item icons cut from one sheet, stretchable nine-slice panels and frames, buttons with their states, health bars, and title lettering. Use when an inventory, shop, HUD, dialog box, or menu of a game needs art, or when item icons do not match each other. 游戏图标、道具图标、背包、技能图标、面板边框、按钮、HUD 时使用。Needs the generate-image skill. Not for characters (game-sprites), backgrounds (game-scenes), or the interface of an ordinary app or website.
---

# Game UI

## Before You Start

This skill holds recipes. The `generate-image` skill makes the pictures: read it first for
the full command, the choice of model, and the spending rules. `imagegen` below stands for
that command.

If it is not installed, ask the user to run
`npx --yes skills@1.5.21 add https://github.com/go-sphere/image-skills -g --skill generate-image`.
With another image tool, the prompts and sizes here still work, but the `imagegen`
commands do not.

Keep text, numbers, and timers in code, so they stay sharp and translatable. Settings,
arrows, and other plain symbols are better as SVG from an icon library.

## Item Icons

Options: `--transparent --quality high --size 1:1 --out work/kit.png`, then `slice`

> Set of four game inventory icons in one image, arranged in an exact 2x2 grid with equal
> cells and wide empty gaps, one object centered in each cell. Top left: [a]. Top right:
> [b]. Bottom left: [c]. Bottom right: [d]. Same [style], outline, and lighting. No grid
> lines, no text, no shadow

```bash
imagegen slice --in work/kit.png --grid 2x2 --names potion,sword,map,ring \
  --size 96x96 --out assets/icons
```

- Name the position of each object, and keep to 3x3 at most.
- The cells must be square: `--grid` is columns x rows, so 3x2 needs `--size 3:2`.
- Look at the sheet before cutting it, and follow the `slice` warnings about objects that
  touch a cell edge.
- For more icons, pass the first sheet as `--ref`: "Same art style, outline, and lighting as
  the reference image, but these objects: ...".
- To match an icon the game already has, use that one as `--ref`.

Rarity, cooldown, amount, and selection belong in code: a colored frame, a dark overlay, a
number. For a locked item, draw the same icon in black at half opacity.

## Panels and Frames

Options: `--transparent --size 512x512`

> Fantasy RPG user interface panel, empty square frame of [carved dark oak with small iron
> corner brackets], plain flat [parchment] center, corners identical, straight edges of even
> thickness with no ornaments in the middle of any side, front view, no text

A panel like this stretches to any size as a nine-slice image: the corners stay as they are
and only the plain edges and the center stretch. In CSS, with a cut just inside the corner
brackets:

```css
border: 36px solid transparent;
border-image: url(panel.png) 110 fill stretch;
```

Godot (`NinePatchRect`), Unity (sprite borders), and Phaser (`add.nineslice`) have the same
feature. Count the empty margin around the frame as part of the cut: `content_box` shows how
wide it is. Test the panel small, wide, and tall.

## Buttons and Bars

Options: `--transparent --size 512x192`, with the panel as `--ref`

> Empty wide game button in the material and style of the reference image, plain flat
> center, identical left and right ends, front view, no text, no icon

Generate only the normal state. Make the others in code so that nothing moves: brighter for
hover, 2 px lower and darker for pressed, gray and half clear for disabled. Keep a visible
focus ring for keyboard and gamepad.

For a health bar, generate the empty frame and fill it in code.

## Title Lettering

Options: `--model sunburst --quality high --transparent --size 16:9 --out title.png`

> Game title lettering that reads "[TITLE]", [style and material], one line, centered, no
> background, no other text

Check every letter. Keep the title in the page as text for screen readers.

## Check

- The icons are told apart at their real size by shape, not only by color.
- They have the same visual weight, outline, and light.
- Text on every panel is readable, also in the longest language.
