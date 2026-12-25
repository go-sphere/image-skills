# Web Assets

Read [prompting.md](prompting.md) first for the general structure of a prompt.

## Contents

Website hero photo; Illustrations; Social card; App icon; Logo and vector art

## Website hero photo

Options: `--model banana --size 16:9 --resolution 2k --out hero.webp`

> Editorial photograph of [subject], [light], shallow depth of field, [palette].
> Subject in the right third, clean uncluttered space on the left for a headline.
> No text, no logos

Put headlines and buttons in HTML, not in the image, so they stay sharp,
translatable, and accessible.

Narrow screens crop the empty side away. Set `object-position` on the subject and
put a soft fade in the page color behind the text, or place the image below it.
Save a smaller file for phones with
`convert --in hero.webp --size 1360x765 --out hero-small.webp` and list both in
`srcset`. Check the page at phone, tablet, and desktop widths.

## Illustrations

Options: `--transparent --size 4:3 --out empty-inbox.webp`

> Friendly flat vector-style illustration for [an empty inbox screen]: [an open cardboard
> box with a small paper plane leaving it], [soft teal and coral palette], thick rounded
> shapes, generous empty margin, no text

Take the palette from the page's CSS as hex colors. For several screens, make one first
and pass it as `--ref`, or the line weight and the colors will differ. Use `.svg` for the
output if the page animates or recolors the picture; it costs several times as much.

## Social card

If the page already has a hero and a logo, lay out the card in HTML at 1200x630
and take a browser screenshot. It is free, matches the site, and the text is exact.

Otherwise use `--size 1200x630 --out og.jpg`, with `gpt` or `sunburst` if the card
contains text. Keep the important content away from the edges.

Save it as JPEG or PNG, since not every link preview reads WebP. `og:image` needs
an absolute URL, so ask for the domain if the project does not show it.

## App icon

Options: `--size 1024x1024`

> App icon, [single bold symbol], simple geometric shapes, strong silhouette,
> [two colors], fills the square, no text, no rounded corners

The operating system rounds the corners itself. iOS rejects transparent icons.

## Logo and vector art

Options: `--transparent --out logo.svg`

> Minimalist logo mark of [symbol], two flat colors [hex, hex], bold simple
> shapes, no gradients, no text

Set the brand name in a real font. Read the SVG afterwards to change colors, remove
stray paths, and shrink the `viewBox` to the artwork, because wide margins make a
small logo look tiny. Preview it in a browser, because ImageMagick can drop shapes.
To turn an existing picture into vectors, see
[editing.md](editing.md#turn-a-picture-into-vectors).
