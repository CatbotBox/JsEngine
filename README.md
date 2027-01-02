# JsEngine

A TypeScript game engine, made for fun. It runs games in a terminal, a browser or a desktop window, with an archetype
ECS modelled on Unity DOTS, 2D and 3D rendering, and a project editor.

## Quick start

The engine, the games and the tests run on [node](https://nodejs.org) (>= 22) or [bun](https://bun.sh)
interchangeably. The `jsengine` CLI (building, serving, the editor, packaging) needs bun.

- Run a game in the terminal under node: add `--node` to the `--target terminal` command below.
- Tests: `bun run check` runs every suite under both runtimes, except the toolchain's unit tests, which run on bun only like the toolchain itself; `bun run test:node` runs the unit tests under node only.

```sh
bun install
bun run demo --project demo/3d                    # browser (default target)
bun run demo --project demo/3d --target terminal  # real terminal
bun run demo --project demo/3d --target window    # Electron window
bun run editor                                    # project editor
bun run jsengine help                             # every command
```

Sample projects: `demo/2d`, `demo/3d`, `demo/swarm` (a twin-stick survival game), `demo/underworks` (an online world seen from
above), and `demo/libraryOnly` (using the engine without the editor or a project manifest).

Keys in `demo/2d`: arrows move the cross, WASD moves the camera, Space spawns a thousand fading pixels, H switches half-block
cells, Enter switches rendering, Backspace switches the sprites, Tab shows the HUD, G logs the system order.

Keys in `demo/3d`:

- WASD moves, Q and E go down and up, dragging looks around, the wheel or Z and X zoom.
- Space spawns a model and Backspace removes one. N picks the next model, R reloads the models, the arrows rotate, `[` and `]`
  shrink and grow, Enter drops a box. The large Bugatti downloads only when you pick it.
- H switches the lights, P the lamp, T the textures, F the LOD, V the meshes. I, J, K and L turn the sun.
- `-` and `=` change the detail, 1 to 4 the anti-aliasing, Y the render pacing. Tab shows the HUD, G logs the system order.
- B switches half-block cells on `cells`. M changes texture filtering and O the surface shader on `gpu`.

`--backend cells|pixels|gpu` picks the renderer: `cells` draws text cells, `pixels` an RGBA framebuffer, `gpu` is
WebGPU (web and window only, opt-in for games). The default is pixels on web and window, cells in the terminal; the
editor opens on gpu and falls back to pixels where WebGPU is missing or its device is lost. `gpu` matches
`pixels` except where it is finer on purpose: it lights per pixel where `pixels` lights per vertex (same formulas), and
its mesh LOD picks finer levels because it renders the full framebuffer. Only `gpu` draws shadows (lights with `castsShadows`,
on by default for directional lights); `pixels` and `cells` draw none.

## Features

- **3D**: `.obj` meshes with `.mtl` materials, directional/point/ambient lighting, mip-mapped textures,
  anti-aliasing, and a multithreaded rasterizer. Parsed meshes are cached under the project's `.jsengine/cache/meshes/` folder (`<obj path>.meshcache`).
- **Textures**: PNG, baseline JPEG and PPM, decoded in-engine with no dependencies.
- **2D**: text and pixel sprites plus HUD elements, drawn alongside 3D.
- **GPU**: custom WGSL surface shaders per entity (`GpuShaderLibrary`, `GpuSurfaceShader`).

Demo keys are listed in each demo's on-screen legend.

## Projects

A project is a folder with `jsengine.project.json`, its scenes, prefabs, data assets and code. `jsengine generate`
writes `<project>/generated/`, which `run`, `build` and the editor start from.

`jsengine new <dir>` makes a project in an empty folder, ready to run and edit: `--template empty` (the default) gives a
start scene with a camera, `2d` adds a sprite and a script that moves it with the arrow keys or WASD through an input
map, plus a title, pause and settings menu (`scripts/menus.ts` and three prefabs), and `3d` adds a light and a cube a
script spins. Each quits on Ctrl+C through `scripts/quit.ts`, the ones without menus on Escape too. The name defaults to
the folder's name (`--name` sets it). The editor's start screen does the same with **New Project…**.

Several people can edit one project at the same time: the editor's Network panel shares it. Read
[Edit a project together](docs/guides/edit-together.md) before you invite somebody.

A build takes in only files of the project, its packages and the engine. It refuses links that lead out of the project's
folder.

To use the engine from a project outside this checkout, run `jsengine link --project <dir>`; `jsengine new` and the
editor's project creation set this up for you.

```sh
bun run jsengine new ../my-game --template 2d             # make a project
bun run jsengine build --target web --project <dir>       # -> dist/web/<folder>/
bun run jsengine package --target window --project <dir>  # desktop app
```

### Playing together

A game with a `server` target can host co-op from its own menu, as `demo/tanks` and `demo/swarm` do. You can host in the
terminal, in a desktop window, in a packaged game and in the editor's Play. A game on a web page can only join. The others
type in the address that the host's game shows. The port opens when somebody presses HOST and closes when the host leaves,
and the host's firewall has to let it through. It is `targets.server.port` in `jsengine.project.json`: 7790 in Tanks, 7777
in Swarm. If you use the editor through an SSH tunnel, forward that port as well. To see all of Swarm's co-op arena, a
terminal has to be at least 160 columns by 45 rows.

Over the internet no address is needed: `jsengine serve --prod` finds matches for the players of its web pages.
[Serve games to friends](docs/guides/serve-to-friends.md#play-together) explains it.

`demo/underworks` is one world for everybody that is always there. The site starts it, and its page walks in by itself:

```sh
bun run jsengine build --target web --prod --project demo/underworks
bun run jsengine serve --prod --no-build        # open http://localhost:8080/underworks/
bun run jsengine online                         # shows how the world does
```

[A world that is always there](docs/guides/lasting-worlds.md) explains it. To try it without the site, start its server alone and open the
page with the server's address behind `?join=`:

```sh
bun run demo --project demo/underworks --target server                                         # listens on port 7795
open 'http://localhost:8080/underworks/?join=ws://localhost:7795'
bun run test:network-load --game=underworks --join=ws://localhost:7795 --players=50 --seconds=60  # 50 bots walk along
```

Its land comes from a seed and its pictures from code: `bun scripts/underworks/generateArt.ts` draws them, and
`bun scripts/underworks/generateLand.ts` lays out the map, whose size is a number at the top of the file.

### Splash screen

Set `"splash"` in `jsengine.project.json` to show a screen before the start scene. `true` shows the engine logo and
"Made with JsEngine". An object replaces that with your own picture and/or text:

```json
"splash": {"image": "art/logo.png", "text": "A game by Studio", "durationMs": 3000, "skippable": false}
```

All four fields are optional. `image` is a `.png`, `.jpg`, `.ppm` or `.pattern.json` file in the project, `durationMs`
runs from 500 to 10000 (default 2000), and `skippable` (default `true`) lets a key, click, tap or pad button end it
early. The game's systems and start scene start when the splash ends. In web and window builds the splash shows while
the assets download, and the game waits for both to finish. Editor play and servers skip it.

`jsengine inspect` prints a project's data without opening the files: `schemas [Type...]`, `systems` (update order),
`scene|prefab <file> [entity [Type.key]]` (the entity tree, or one entity's non-default fields), `asset <file> [field.path]`,
`blueprint <file> [node]` and `project`. Long output becomes an overview; name a part, use `--find <text>` or add `--full`.
[The command line](docs/guides/command-line.md) has the shortest way for the common jobs.

`jsengine data` changes them the way the editor would and saves in the editor's format: `set` (an entity's
`Type.key[.path]`, a data asset's `field.path` or a blueprint's `node.key`), `add-component`, `remove-component`,
`create-entity`, `destroy-entity`, `reparent`, `rename` and `paint` (tiles); values are checked against the schemas, `--dry-run` writes nothing.

`jsengine world` queries and drives a running world instead: `start` builds the project as the editor does and runs
it headless in a background process (one per project, starting in edit mode), then `entities`, `get <entity>
[Type[.key]]` (non-default fields unless `--full`), `set <entity> <Type.key> <value>`, `step [N]`, `play`, `pause`,
`edit` (stop play and restore the scene), `status` and `stop`. Changes stay in the world; the files are untouched.

### Editor extensions

`"editorExtensions": "editor/extensions.ts"` in `jsengine.project.json` names a module of the project that runs inside the
editor. It is built with the project and stays out of the game. The module exports `registerEditorExtensions(editor)`.
It has the rights of the editor, so after somebody else changed it in a shared project, the editor asks you before it loads it
([more](docs/guides/edit-together.md#changed-inspector-controls)).

`editor.registerFieldDrawer(typeName, factory)` gives the Inspector your own controls for every field of a type, also
inside lists. The type is one your code names, such as `type Fraction = number` or an interface. This one shows a
`Fraction` as a percentage:

```ts
import type {EditorExtensions} from "@jsengine/editor/extensions";
import {steppedNumber, UiNumberField} from "@jsengine/engine/ui";

export function registerEditorExtensions(editor: EditorExtensions): void {
    editor.registerFieldDrawer("Fraction", ({world, spawn}) => {
        const control = spawn("percent", [Object.assign(new UiNumberField(), {max: 100})]);
        const percent = () => world.entityManager.getComponent<UiNumberField>(control, UiNumberField)!;
        let start: readonly number[] = [];
        return {
            controls: [control],
            dragIsOneUndoStep: true,
            show: values => {
                percent().value = Number(values[0]) * 100;
                percent().mixed = values.some(value => value !== values[0]);
            },
            edited: (_control, event, values) => {
                if (event === "change") return {values: values.map(() => percent().value / 100)};
                if (typeof event === "string") return undefined;
                if (event.begins) start = values.map(Number);
                return {values: start.map(value => steppedNumber(value * 100, event.steps, percent()) / 100)};
            },
        };
    });
}
```

- The factory spawns every control and returns them in `controls`.
- `show` and `edited` get one value per selected entity. `edited` returns the new values as one undo step,
  `{problem: "…"}` to refuse the edit with a message, or `undefined` to change nothing.
- The event is `"change"`, `"submit"` or `"click"`. While the selected values differ, a drag or an arrow key on a number
  field sends an object instead: `steps` counts from where the gesture began, `begins` marks its first event and `index`
  is the axis of a vector field.

An extension can import `@jsengine/engine/core`, `/input`, `/rendering`, `/ui`, `/ui/audio`, `/ui/curve` and
`/ui/textArea`, which it shares with the editor. The build warns about any other engine module.

### Editing the editor

The editor is a project of its own in `src/editor/app`. Press Play to run the changed editor inside the one you work in.
`--nested-project` names the project that the inner one opens; it can't open any other:

```sh
bun run editor --project src/editor/app --nested-project demo/2d
```

## Deploying

`bun run web:deploy` builds the samples (2D, 3D and Swarm) with Tanks, Marble and Shopkeeper into `dist/web-prod` and uploads them
to Cloudflare Pages (the first run opens a browser to log in). `bun run web:serve --prod` serves the same build on this computer, and `--lan` serves it to phones and other devices on
the network.
It also keeps online scores for Marble, Swarm and Tanks. [Serve games to friends](docs/guides/serve-to-friends.md) explains
that, and how to let people in over the internet.
`jsengine build --target web --prod --project demo/<name>` rebuilds one game's folder and leaves the others in place.

A game's page takes options in its address, for example when you embed it in another page:

- `?backend=gpu`, `pixels` or `cells` picks the renderer.
- `?autostart=0` shows a "Click to play" page first. Without it the game starts at once, and its sound with the first click, tap or key.
- `?cols=120&rows=40` fixes the size of the grid on cells.
- `?width=640&height=384` fixes the size of the picture on pixels, and `?scale=N` draws each of its pixels as N screen pixels.
- `?threads=N` sets the number of threads that draw 3D.

A deployed game can be added to the home screen of an Android phone or an iPhone. [Games on a phone](docs/guides/phones.md) says how,
and where its name and icon come from.

- Project name defaults to `jsengine` (`wrangler.toml`); pass `--project-name=<name>` to change it.
- In CI, set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, and create the project once with
  `bunx wrangler pages project create <name>`.

## Credits

- `src/hosts/web/coi-serviceworker.js`: [coi-serviceworker](https://github.com/gzuidhof/coi-serviceworker) v0.1.7 by
  Guido Zuidhof and contributors, MIT License, vendored unmodified.
- `src/hosts/terminal/ansi/ansiKeyDecoder.ts`: a port of Node.js's readline key decoder, MIT License.
- `src/editor/app/scripts/fileIconPictureAlphas.ts`: icons from [Lucide](https://lucide.dev)
  v1.94.0 (`lucide-static`), ISC License (`assets/editor/fileIcons/LICENSE`), rasterised to opacity maps
  by `scripts/generateFileIconPictures.ts`.
- `docs/assets/fonts`: the fonts of the documentation, cut down to the characters it needs, each under the SIL Open Font
  License 1.1 with the licence next to it: [Gabarito](https://github.com/naipefoundry/gabarito) by the Gabarito Project
  Authors, and [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next) and
  [Atkinson Hyperlegible Mono](https://github.com/googlefonts/atkinson-hyperlegible-next-mono) by the Atkinson
  Hyperlegible project authors.
- `demo/shopkeeper/sounds`: the coins, paper, wood, cloth, door and bell noises are cut from public domain recordings on
  Wikimedia Commons: [Book paper pages assorted](https://commons.wikimedia.org/wiki/File:Book_paper_pages_assorted.ogg),
  [Door handle creaking](https://commons.wikimedia.org/wiki/File:Door_handle_creaking.ogg),
  [Knocking on wood or door](https://commons.wikimedia.org/wiki/File:Knocking_on_wood_or_door.ogg),
  [Soothing jingling little bells ambience](https://commons.wikimedia.org/wiki/File:Soothing_jingling_little_bells_ambience.ogg)
  and [Striking a bell 15cm large](https://commons.wikimedia.org/wiki/File:Striking_a_bell_15cm_large.ogg) by stephan;
  [Closing an old door](https://commons.wikimedia.org/wiki/File:Closing_an_old_door.ogg),
  [Coins dropped in wooden moneybox](https://commons.wikimedia.org/wiki/File:Coins_dropped_in_wooden_moneybox.ogg)
  and [Shaking coins in palm](https://commons.wikimedia.org/wiki/File:Shaking_coins_in_palm.ogg) by ezwa;
  [Hardcover books dropped](https://commons.wikimedia.org/wiki/File:Hardcover_books_dropped.ogg)
  and [Softcover books dropped](https://commons.wikimedia.org/wiki/File:Softcover_books_dropped.ogg) by stilgar;
  [Turning a page](https://commons.wikimedia.org/wiki/File:Turning_a_page.ogg) by planish;
  [Wooden desk drawer](https://commons.wikimedia.org/wiki/File:Wooden_desk_drawer.ogg) by hugh.
- `demo/shopkeeper/sounds/music*.mp3`: the frame drum and tambourine come from the
  [Versilian Community Sample Library](https://github.com/sgossner/VCSL) by Versilian Studios, Sam Gossner and
  contributors, CC0 1.0. `scripts/fetchRecordings.ts` downloads every recording listed in
  `scripts/shopkeeper/shopRecordings.ts` into the folder named by `SOUND_RECORDINGS`.
