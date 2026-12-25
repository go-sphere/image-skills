---
name: app-icons
description: Design an app icon and export every file the project needs - the iOS and Xcode icon set with dark and tinted versions, Android adaptive icon with its themed monochrome layer, Play Store icon, Expo and Flutter icons, favicon, and PWA icons. Use when an app still has the default icon, when an icon is cut off, blurry, or rejected by a store, or when one picture has to become all icon sizes. 应用图标、App 图标、启动器图标、自适应图标、favicon 时使用。Needs the generate-image skill. Not for icons inside the interface.
---

# App Icons

## Before You Start

This skill holds recipes. The `generate-image` skill makes the pictures: read it first for
the full command, the choice of model, and the spending rules. `imagegen` below stands for
that command.

If it is not installed, ask the user to run
`npx --yes skills@1.5.21 add https://github.com/go-sphere/image-skills -g --skill generate-image`.
With another image tool, the prompts and sizes here still work, but the `imagegen`
commands do not.

## Plan

Find out what the project uses, since that decides what to export:

| Project | Sign | `--platforms` |
| --- | --- | --- |
| iOS | `AppIcon.appiconset` | `ios` |
| Android | `res/mipmap-*` | `android` |
| Expo | `app.json` or `app.config.*` with `expo` | `expo` |
| Flutter | `pubspec.yaml` with `ios/` and `android/` | `ios,android` |
| Website, PWA | `index.html`, a web manifest | `web` |

If an Xcode project has an `.icon` folder, it uses Icon Composer. Leave the asset catalog
alone and give the user the transparent symbol as a layer for that app.

Look at the app for its colors and its purpose. If there is a logo, use it instead of
inventing one. Otherwise pick one idea: a single object or shape that stands for what the
app does. Text, screenshots, and photos do not work at 48 px.

## Design

An icon in two layers, a symbol and a background, is the best start. It gives you every
version from one paid image.

Options: `--transparent --size 1024x1024 --quality high --out work/symbol.png`

> App icon symbol: [a paper plane made of two folded planes], simple geometric shapes, strong
> silhouette, [white and amber], flat, clean hard edges, centered, no background, no frame,
> no rounded square, no shadow, no text

Choose a background color from the app that contrasts with the symbol. For a gradient or a
pattern, use a square picture without transparency.

Show the symbol to the user before you go on. For a choice, make two or three different
ideas rather than versions of one.

**A full picture instead**, common for games: generate `--size 1024x1024` without
`--transparent`, "fills the square, the face in the middle, no text, no frame, no rounded
corners". Android still needs layers, so make the character again with `--ref` and
`--transparent`, and use both: `--in` for the picture and `--foreground` and
`--background` for the adaptive icon.

**One color for themed icons.** Android and iOS tint this version themselves, and only its
shape counts. If the symbol is one clear shape, pass the same file as `--monochrome`. If
its parts would melt into a blob, generate it: "The symbol from the reference image as a
single white shape, the parts separated by clear gaps, transparent background".

## Export

```bash
imagegen icons --foreground work/symbol.png --background "#3B2F8C" \
  --monochrome work/symbol.png --platforms ios,android,web --out work/icons
```

This works offline and costs nothing. It places the symbol inside the area that no mask cuts,
whatever margin the file has, and writes the icon for the App Store without an alpha channel,
which would be rejected.

Look at `work/icons/preview.png`: the iOS versions, the round Android versions, and 64, 32,
and 16 px. If the symbol is unclear at 32 px, simplify it instead of changing sizes.

## Install

Replace the files the project already has. Look at what is there first, and check
`git status` so that nothing unsaved is lost.

**iOS.** Replace the contents of `AppIcon.appiconset` with `ios/AppIcon.appiconset`. Without
`--foreground` or `--monochrome` there is no dark or tinted file, and the system makes those
versions itself.

**Android.** Copy `android/res` over `app/src/main/res`. Then remove what the old icon left,
or the build fails with duplicate resources or shows the old icon:

- `ic_launcher*.webp` next to the new `.png` files
- `ic_launcher.xml` in `mipmap-anydpi`, if the new one is in `mipmap-anydpi-v26`
- a second `ic_launcher_background` color in `values/`
- `ic_launcher_round.*`: delete these files and the `android:roundIcon` attribute. The adaptive
  icon covers round launchers.

`play-store-icon.png` is for the Play Console, not for the app.

**Flutter.** The same two steps, in `ios/Runner/Assets.xcassets` and
`android/app/src/main/res`.

**Expo.** Copy the files to `assets/images`. Expo makes the sizes:

```json
{
  "expo": {
    "icon": "./assets/images/icon.png",
    "ios": {
      "icon": {
        "light": "./assets/images/icon.png",
        "dark": "./assets/images/icon-dark.png",
        "tinted": "./assets/images/icon-tinted.png"
      }
    },
    "android": {
      "adaptiveIcon": {
        "foregroundImage": "./assets/images/adaptive-foreground.png",
        "monochromeImage": "./assets/images/adaptive-monochrome.png",
        "backgroundColor": "#3B2F8C"
      }
    },
    "web": { "favicon": "./assets/images/favicon.png" }
  }
}
```

With a background picture, use `backgroundImage` and `adaptive-background.png`.
`splash-icon.png` is for the `expo-splash-screen` plugin. Icons change only in a new build,
not in Expo Go.

**Web.** Copy `web/` to the folder that is served as the root:

```html
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
```

```json
"icons": [
  { "src": "/icon-192.png", "sizes": "192x192", "type": "image/png" },
  { "src": "/icon-512.png", "sizes": "512x512", "type": "image/png" },
  { "src": "/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
]
```

The last entry is safe with layers. With a full picture, check first that nothing important
lies outside the middle 80%. If the logo is an SVG, add it as a second
`<link rel="icon" type="image/svg+xml">`.

## Check

- Build the app and look at the icon on the home screen, if a simulator is available. Launchers
  cache icons, so uninstall the app first.
- No default icon is left: search for `ic_launcher`, `AppIcon`, and `favicon`.
- The icon differs from the well-known apps in its category.
