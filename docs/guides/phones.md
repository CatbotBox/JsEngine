# Games on a phone

The web build of a game can go on the home screen of a phone. It then has its own icon and name there, and it opens without the
bars of the browser.

## Put it on the internet

1. Build the game: `jsengine build --target web --prod --project ../my-game`.
2. Upload the folder `dist/web-prod/my-game` to a web host. The address has to start with `https://`. Without that a phone doesn't
   offer to install the game, and WebGPU stays off.

To use several cores, the page needs the headers `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy`. Hosts such as
GitHub Pages can't send them. There the page reloads itself once on the first visit, before the game loads, and has them from then
on. Where that can't work, for example inside a frame of another site, the game runs on one core.

An iPhone draws with WebGPU from iOS 26 on. On an older one the engine uses its `pixels` backend, which is slower and simpler.

A phone packs two or three pixels into the space of one. By default the engine draws one of its own for each such group, which keeps sizes the same on every screen but makes text soft. A game that sizes itself to the screen can use every pixel: set `"pixelScale": 1` for the `web` target in `jsengine.project.json`. A game with a `UiScreenFit` asset, or one that reads `DevicePixelRatio`, already does.

## Add it to the home screen

On Android, open the address in Chrome. Choose **Add to Home screen** in the menu with the three dots, then **Install**.

On an iPhone, open the address in Safari. Tap **Share**, then **Add to Home Screen**. If there is a switch **Open as Web App**, leave
it on.

An iPhone keeps the saved games of the browser and of the home screen apart, so a game started in Safari doesn't go on in the
installed one.

Which way up the installed game is held is set by the project, see [Landscape or portrait](#landscape-or-portrait).

## Name and icon

The name is the `name` in `jsengine.project.json`. The icons come from the folder `icon` of the project:

| File | What it is for |
| --- | --- |
| `icon.png` | The icon of the game. It has to be square; 512 x 512 pixels is a good size. |
| `icon-maskable.png` | The icon for phones that cut it to a circle or another shape. Fill the whole square with colour and keep the picture in the middle 80 %. |

Without `icon-maskable.png` the engine puts a smaller `icon.png` on a plain ground, and without an `icon.png` it uses its own icon.

If a page is not meant to be installed, write `"installable": false` in the `web` target of `jsengine.project.json`.

## Keep the screen on

A phone that is played by tilting it, or with a gamepad, gets no touches and would dim and turn the screen off. While a game runs,
its page therefore asks the browser to keep the screen on. This needs no code.

To let the screen sleep, write `"keepScreenOn": false` at the top level of `jsengine.project.json`. The same file holds the
`targets`.

Game code reads and changes it while the game runs:

```ts
const hostWindow = world.resources.getOrCreate(HostWindow);
const LET_THE_SCREEN_SLEEP = false;
hostWindow.requestKeepScreenOn(LET_THE_SCREEN_SLEEP);
```

`keepScreenOn` says what was last asked for. `keepScreenOnSupported` is false in a browser that can't do it, and on an address
that doesn't start with `https://`.

For a switch in the settings menu, give a row the component `SettingRow` with `"kind": "KeepScreenOn"` and a `boolean` field that
is `true`. The player's choice is saved with the other settings. It is applied when the game starts and each time it changes, and
it replaces what the project file says. The row is hidden where the browser can't keep the screen on.

A browser may refuse, for example to save battery. The game goes on as before, and the page asks again when it is shown again or
the player presses a key or touches the screen. A press on a gamepad doesn't count.

## Landscape or portrait

A game states how it is held once, at the top level of `jsengine.project.json`:

```json
"orientation": "landscape"
```

It is `"landscape"`, `"portrait"` or `"any"`. A project that says nothing gets `"any"`, and the phone turns the picture as it
likes.

How far the engine gets depends on the browser:

| Where the game runs | What happens |
| --- | --- |
| Android, installed on the home screen | The picture is locked from the start. |
| Android, in a tab made fullscreen | The picture is locked while the page is fullscreen. Leaving fullscreen unlocks it. |
| Android, in a tab | A phone held the wrong way shows a notice. Its button goes fullscreen and locks in one press. |
| iPhone and iPad | These can't lock. A phone or tablet held the wrong way shows a notice. |

The notice can always be dismissed. A desktop never shows it.

Game code reads and changes the orientation while the game runs:

```ts
const hostWindow = world.resources.getOrCreate(HostWindow);
hostWindow.requestOrientation("portrait");
```

There is no setting for the player: the game decides.

## Show as much of the world as on a desktop

`PixelRenderSettings` in a scene says how much of a 2D world the screen shows. With `fitWidthUnits` and `fitHeightUnits`, that part is
always in view. A screen of another shape then shows more than that, an upright phone much more. With `fitAreaSquareUnits`, every screen
shows about the same area: a wide one more to the sides, an upright one more above and below. That is fair in a game against others.

```json
"PixelRenderSettings": {"fitAreaSquareUnits": 3600}
```

## Keep clear of the notch

The picture fills the whole screen, also under the notch, the round corners and the home bar. Your user interface stays clear of
them without any work: each root of it is placed in the free part of the screen. A panel that fills the screen still has its
background up to the edges, and so does a plain bar in it that touches an edge. Text and buttons stay in the free part.

This would be wrong for something that belongs to a place in the world, such as a name over a head. Give such a root the component
`UiWholeScreen`, and its position counts from the corner of the whole screen:

```ts
commands.createEntity("Name tag", [new UiText(), new UiOffset(), new UiWholeScreen()]);
```

In a scene or prefab file it is `"UiWholeScreen": {}` among the components of the root.

The resource `ScreenSafeArea` says how much is covered. `left`, `top`, `right` and `bottom` are parts of the screen from 0 to 1, and
all of them are 0 on a screen with nothing in the way.

A panel that doesn't scroll and is taller than the free part still runs under an edge. Call `fitBetweenCoveredEdges` for it every
frame: where rows are missing it closes the gaps between the parts of the panel, then its padding, from `roomy` down to `tightest` at
most.

```ts
fitBetweenCoveredEdges(world, panel, {roomy: {gap: 1, paddingY: 0.5}, tightest: {gap: 0, paddingY: 0}});
```
