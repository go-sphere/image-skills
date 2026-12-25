# Editing Images

Every edit starts with `--ref`. The first reference is the image being edited, and the
others show what to take from elsewhere.

## Change one thing

> Change only [the sky to a sunset]. Keep everything else exactly the same:
> subject, pose, colors, framing, and text.

Say what stays as well as what changes. Add `--mask` with `--model banana` when the
rest must stay untouched. Edit from the original file each time, since repeated
edits of edits lose quality.

If `gpt` keeps redrawing the whole picture, try `--extra '{"complexity":"low"}'`, which
makes it plan less, or switch to `banana`. The effect was small in testing.

Do simple changes without a model: crop, mirror, or shift a hue locally.

## Combine several images

Options: `--ref frog.png --ref hat.png`

> Put the hat from Picture 2 on the frog from Picture 1. Keep the frog, its pose,
> outline, and colors exactly the same.

References are numbered in the order they are given. Say what to take from each one:
the subject, the clothes, the style, or the colors.

## Change the style

> Redraw this picture as [flat vector illustration, thick outlines, three colors]. Keep
> the composition, the poses, and every object.

To copy a style instead, reverse the roles: "Same art style, palette, and outline as the
reference image. Subject: [something new]."

## Extend a picture

Options: `--model banana --size 16:9`

> Extend this picture into a wide scene: the same [frog] in the same place, [standing on
> a lily pad in a calm pond with reeds on both sides]. Same outline and shading.

The subject is redrawn slightly smaller to make room, so compare it with the original.

## Translate text

> Translate all text in this image into [language]. Keep the layout, fonts, colors, and
> pictures.

Check every word, including small print.

## Turn a picture into vectors

Options: `--ref art.png --out art.svg`

> Convert this image into a clean, faithful flat vector SVG. Keep the same shapes,
> colors, and layout.

It works for flat art. Photos and fine detail do not convert well.

## Enlarge, or split into layers

Both need Nano Banana. See [models.md](models.md#nano-banana-3).
