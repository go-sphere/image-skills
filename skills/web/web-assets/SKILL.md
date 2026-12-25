---
name: web-assets
description: Recipes for website and web app images - hero photos with room for a headline, section illustrations, repeating background textures, Open Graph and social cards, logos and other SVG art, favicons - with responsive sizes and small files. Use when a landing page, blog, shop, or web app is missing pictures, shows placeholders, or has no link preview or favicon. 网页配图、落地页、头图、插画、社交分享图、logo、网站图标时使用。Needs the generate-image skill. Not for charts, simple interface icons, or mobile apps (app-screens).
---

# Web Assets

## Before You Start

This skill holds recipes. The `generate-image` skill makes the pictures: read it first for
the full command, the choice of model, and the spending rules. `imagegen` below stands for
that command.

If it is not installed, ask the user to run
`npx --yes skills@1.5.21 add https://github.com/go-sphere/image-skills -g --skill generate-image`.
With another image tool, the prompts and sizes here still work, but the `imagegen`
commands do not.

Take the palette from the page's CSS and pass it as hex colors. Put headlines and buttons in
HTML, not in the picture, so they stay sharp, translatable, and accessible.

## Hero Photo

Options: `--model banana --size 16:9 --resolution 2k --out hero.webp`

> Editorial photograph of [subject], [light], shallow depth of field, [palette].
> Subject in the right third, clean uncluttered space on the left for a headline.
> No text, no logos

Narrow screens crop the empty side away. Set `object-position` on the subject and put a soft
fade in the page color behind the text, or place the image below it. Save a smaller file for
phones with `imagegen convert --in hero.webp --size 1360x765 --out hero-small.webp` and list
both in `srcset`. Set `width` and `height`, and do not lazy-load the hero. Check the page at
phone, tablet, and desktop widths.

Do not present a generated picture as a real customer, team member, place, or product.

## Illustrations

Options: `--transparent --size 4:3 --out empty-inbox.webp`

> Friendly flat vector-style illustration for [an empty inbox screen]: [an open cardboard box
> with a small paper plane leaving it], [soft teal and coral palette], thick rounded shapes,
> generous empty margin, no text

For several screens, make one first and pass it as `--ref`, or the line weight and the colors
will differ. Use `.svg` for the output if the page animates or recolors the picture; it costs
several times as much.

## Background Textures

Write gradients, dots, grids, and noise in CSS. For paper, fabric, or a drawn pattern:

Options: `--size 1:1 --out work/paper.png`

> Seamless tileable texture of [warm handmade paper], even flat lighting, uniform detail, very
> low contrast, no focal point, no border

`imagegen tile --in work/paper.png --blend 12 --out paper.webp --preview work/paper-3x3.png`
hides the seams. Look at the preview, and check that text on the texture stays readable.

## Social Card

If the page already has a hero and a logo, lay out the card in HTML at 1200x630 and take a
browser screenshot. It is free, matches the site, and the text is exact.

Otherwise use `--size 1200x630 --out og.jpg`, with `gpt` or `sunburst` if the card contains
text. Keep the important content away from the edges.

Save it as JPEG or PNG, since not every link preview reads WebP. `og:image` needs an absolute
URL, so ask for the domain if the project does not show it.

## Logo and Vector Art

Options: `--transparent --out logo.svg`

> Minimalist logo mark of [symbol], two flat colors [hex, hex], bold simple shapes, no
> gradients, no text

Set the brand name in a real font. Read the SVG afterwards to change colors, remove stray
paths, and shrink the `viewBox` to the artwork, because wide margins make a small logo look
tiny. Preview it in a browser, because ImageMagick can drop shapes. To turn an existing
picture into vectors, see `references/editing.md` of `generate-image`.

## Favicon

Use the logo, not a new picture. An SVG logo can serve directly:
`<link rel="icon" href="/logo.svg" type="image/svg+xml">`.

For the other files, take a browser screenshot of the logo at 1024x1024 with a transparent
background and run:

```bash
imagegen icons --foreground work/logo.png --background "#FFFFFF" --platforms web --out work/icons
```

It writes `favicon.ico`, `apple-touch-icon.png`, `icon-192.png`, and `icon-512.png`. Look at
the 16 px version in `preview.png`; if it is unclear, use only the main shape of the logo.

```html
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
```

## Check

- Every picture has `alt` text, or `alt=""` if it is decoration.
- Photos are `.webp` and no wider than twice their size on the page.
- The headline is readable over the picture at every width.
