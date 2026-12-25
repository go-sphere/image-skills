# Prompting Guide

General advice for every image. Recipes by topic:

- [game-assets.md](game-assets.md): sprites, item sets, pixel art, characters, animation,
  tiles, backgrounds, interface panels
- [web-assets.md](web-assets.md): hero photos, illustrations, social cards, icons, logos
- [editing.md](editing.md): changing, combining, extending, translating, and vectorizing
  existing images

## Plan the Set First

For more than two or three images, list them before generating: name, size on screen,
transparent or not, and format. The list shows what can share one sheet, what needs a
new image at all, and what the whole job costs.

Then work from the general to the specific:

1. **Settle the style with one image**, the one that shows it best, usually the main
   character or the hero. Use `--quality high` for it.
2. **Derive everything else from it** with `--ref`, and describe only what is different.
3. **Check early at real size.** Place the first few images in the page or the game
   before making the rest.

If the project will need more art later, offer to keep a list in its README, so the next
session can match the style:

| Asset | Size on screen | File | Model and prompt |
| --- | --- | --- | --- |
| Fox, idle | 128x128 | `assets/fox.png` | `gpt`, "Chunky cartoon fox..." |

## Structure

Write plain sentences in this order, and drop what does not matter:

1. **Asset and subject:** "Game inventory icon of a red health potion"
2. **Style:** medium, era, line weight, palette. Hex colors work.
3. **Framing:** view angle, position, empty space, crop
4. **Light and mood**
5. **Constraints:** "no text, no border, single object"

Name the kind of asset. "Mobile game icon" and "editorial photo" carry a lot of
style on their own. Describe the look instead of naming a living artist or a
studio. Quote text that must appear, and spell out exactly where it goes.

Ask only for what you can see. Models cannot follow "32 px" or "2 MB"; use
`--size` and `--out` for that.

## Shapes

| Use | `--size` |
| --- | --- |
| Website hero, slide, game background | `16:9` |
| Wide banner | `21:9` |
| Phone screen, story | `9:16` |
| Blog or card thumbnail | `3:2` or `4:3` |
| Poster, book cover | `2:3` |
| Avatar, icon, item, tile | `1:1` |
| Link preview (Open Graph) | `1200x630` |

Give exact pixels when the code expects them. Otherwise generate at a ratio and make
the smaller files with `convert`. For an avatar, ask for "head and shoulders, centered,
room around the head", because the page crops it to a circle.

## Fixing a Weak Result

| Problem | Try |
| --- | --- |
| Misspelled text | `sunburst` with `--quality high`, or put the text in code |
| Unwanted extras | Name them: "no people, no background objects" |
| Busy or generic look | Cut adjectives, then give one style and a palette |
| Wrong composition | State the position of the subject and of the empty space |
| Opaque or fringed cutout | Another model, or ask for "clean hard edges, no glow" |
| Glow or dirty backdrop around a cutout | View it on a solid color first: some viewers show the hidden color of transparent pixels |
| Set does not match | `--ref` with the image that looks right |
| Same mistake twice | Change the approach, not the wording: another model, a reference image, or two simpler images |
