---
name: app-screens
description: Recipes for the pictures inside a mobile app and on its store page - splash screens, onboarding illustrations, empty, error, and success states, badges, default avatars, dark mode versions, the Google Play feature graphic, and store screenshots - with the right densities for iOS, Android, Flutter, React Native, and Expo. Use when an app screen looks bare, uses a stock or placeholder image, or a store listing needs graphics. 启动图、引导页插画、空状态、App 插图、成就徽章、商店横幅、应用商店截图时使用。Needs the generate-image skill. Not for the app icon (app-icons) or websites (web-assets).
---

# App Screens

## Before You Start

This skill holds recipes. The `generate-image` skill makes the pictures: read it first for
the full command, the choice of model, and the spending rules. `imagegen` below stands for
that command.

If it is not installed, ask the user to run
`npx --yes skills@1.5.21 add https://github.com/go-sphere/image-skills -g --skill generate-image`.
With another image tool, the prompts and sizes here still work, but the `imagegen`
commands do not.

## Plan

List the pictures first: screen, size in points, light and dark, format. Read the theme file
for the colors and give them to the model as hex values.

Make the picture that shows the style best with `--quality high`, show it to the user, and
pass it as `--ref` for all the others. Titles, buttons, and labels stay in the app, never in
the picture.

## Onboarding and Empty States

Options: `--transparent --size 1:1 --out work/empty-inbox.png`

> Friendly flat illustration for [an empty inbox screen] of a mobile app: [an open box with a
> small paper plane leaving it], [#0F766E, #FB923C, and warm gray], flat color shapes without
> outlines, thick rounded forms, few details, one clear subject, generous empty margin, no
> text, no phone, no user interface

Leave the background color of the screen out of the palette, because parts in that color
vanish. Say in every prompt whether shapes have outlines, also with `--ref`, or some pictures
of the set get them and others do not.

- **Onboarding:** one idea per page, the same character or object on all of them, at the same
  size and height, so that swiping feels calm.
- **Empty state:** small and quiet, about 160-240 points wide. It should point to the button
  below it, not compete with it.
- **Error:** calm, not alarming. No broken robots for a failed payment.
- **Success:** can be the most lively one. Do the confetti in code.

**Dark mode.** Look at the transparent picture on both background colors. If dark lines
vanish, make a second version: "The picture from the reference image with the same shapes and
layout, adjusted for a dark background: light outlines, muted fills".

**SVG** suits flat pictures that the app recolors or animates, but costs several times as
much, and Android converts only simple SVG files to a vector drawable. A `.png` or `.webp` is
safer.

## Badges and Avatars

Draw badges as one sheet and cut it with `slice`, as described in `generate-image`: same
frame, different symbol. Show locked badges in gray in code.

For default avatars ask for "head and shoulders, centered, room around the head, plain
background in [color]", because the app crops them to a circle.

## Densities

Generate once at the largest size and make the rest offline. For a picture 240 points wide:

```bash
imagegen convert --in work/empty.png --transparent --size 720x720 --out Empty@3x.png
imagegen convert --in work/empty.png --transparent --size 480x480 --out Empty@2x.png
```

| Target | Files |
| --- | --- |
| iOS | An `.imageset` with `@2x` and `@3x` |
| Android | `drawable-xhdpi` (2x), `drawable-xxhdpi` (3x), `drawable-xxxhdpi` (4x), same name, lowercase with underscores |
| Flutter | `empty.png` (1x), `2.0x/empty.png`, `3.0x/empty.png`; list only the first in `pubspec.yaml` |
| React Native, Expo | `empty.png` (1x), `empty@2x.png`, `empty@3x.png` |

Put a full-screen picture into Android's `drawable-nodpi` once, as `.webp`.

## Splash Screen

A splash screen is one symbol on one color. The system draws it before the app runs, so
there is no room for a scene, a slogan, or a progress bar. Use the symbol of the app icon,
and the background color of the first screen so that nothing flashes.

- **Android 12 and later** shows the app icon by itself. For another symbol, set
  `windowSplashScreenAnimatedIcon` in the theme. Its canvas is 288 dp, and everything outside
  the middle circle of 192 dp is cut off.
- **iOS** uses the launch screen of the project: the symbol as an image set, centered, on a
  color from the asset catalog.
- **Expo:** `imagegen icons` with `--foreground`, `--background`, and `--platforms expo` writes
  a fitting `splash-icon.png`:

```json
["expo-splash-screen", {
  "image": "./assets/images/splash-icon.png",
  "imageWidth": 200,
  "backgroundColor": "#FFFFFF",
  "dark": { "image": "./assets/images/splash-icon.png", "backgroundColor": "#111111" }
}]
```

If the user wants a full illustration, build it as the first screen of the app.

## Store Graphics

**Google Play feature graphic:** exactly 1024x500, without transparency.

Options: `--size 1024x500 --out feature.jpg`, with the app icon or an illustration as `--ref`

> Wide banner in the style and colors of the reference image, [scene], main subject in the
> middle, calm edges, no text, no phone

Set a short slogan in HTML over the picture and take a screenshot, or leave it out. Google
puts a play button in the middle if there is a video.

**Store screenshots** must show the real app. Never let a model draw or redraw the
interface: it changes text and invents functions, and stores reject misleading pictures.

1. Take screenshots in a simulator with good example data.
2. Lay them out in HTML: a headline, the screenshot in a plain frame, a background. Only the
   background may be generated.
3. Take a browser screenshot at the exact size.

Google Play accepts sides from 320 to 3840 px for phones. Apple's sizes change with new
devices, so look them up in the
[screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/).

## Check

- The pictures look right on the smallest phone, a tablet, and in dark mode.
- With large system text, the button is still visible below the picture.
- Decorative pictures are hidden from screen readers; others have a label.
- The files add little to the download. A flat picture should stay below about 200 KB.
