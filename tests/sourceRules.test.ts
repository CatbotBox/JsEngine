import {describe, expect, test} from "../src/engine/testing/harness";
import type * as Fs from "fs";
import type * as Path from "path";
import type * as TypeScript from "typescript";

const fs = require("fs") as typeof Fs;
const path = require("path") as typeof Path;
const ts = require("typescript") as typeof TypeScript;

const ROOT = path.join(__dirname, "..");
const SRC = path.join(ROOT, "src");
const DEMO = path.join(ROOT, "demo");
const TYPESCRIPT_EXTENSION = ".ts";
const TEST_SUFFIX = ".test.ts";
const BUILD_OUTPUT_DIRECTORIES = new Set(["dist", "dist-prod", "node_modules"]);

const NODE_API_USE = /require\("(fs|path|os|zlib|worker_threads|util|readline)"\)|from "(node:)?(fs|path|os|zlib|worker_threads|util|perf_hooks|timers|readline)"|process\.(stdout|stdin|env)/;
const NODE_API_HOSTS = ["src/hosts/terminal/", "src/hosts/desktop/", "src/editor/desktop/", "src/toolchain/"];

const BUN_TEST_IMPORT = /from\s+["']bun:test["']|require\(\s*["']bun:test["']\s*\)/;
const HARNESS = path.join(SRC, "engine", "testing", "harness.ts");
const SUITE_ROOTS = [SRC, DEMO];

const SOURCE_IMPORT = /(?:from|import|require)\s*\(?\s*["'](\.{1,2}(?:\/[^"']*)?|@jsengine\/[^"']*)["']/g;
const RESOLVE_SUFFIXES = ["", ".ts", ".js", "/index.ts"];

const BACKENDS = ["backends/cells", "backends/pixels", "backends/gpu"];
const TERMINAL_INPUT = "hosts/terminalInput";
const DEMO_BACKENDS = ["demo backend cells", "demo backend pixels", "demo backend gpu"];
const EDITOR_PROTOCOL = "editor protocol";
const EDITOR_MODEL = "editor model";
const EDITOR_MODEL_IMPORTS = ["engine", "editor project", EDITOR_PROTOCOL, EDITOR_MODEL];
const DEMO_GENERATED = "demo generated";
const DEMO_LAYER_PREFIX = /^demo\b/;
const EDITOR_APP = "editor app";
const EDITOR_APP_IMPORTS = ["engine", "editor project", EDITOR_PROTOCOL, EDITOR_MODEL, EDITOR_APP];
const EDITOR_APP_BACKENDS = ["editor app backend cells", "editor app backend pixels", "editor app backend gpu"];
const EDITOR_APP_GENERATED = "editor app generated";
const EDITOR_APP_RELATIVE_IMPORT_LAYERS = [...EDITOR_APP_IMPORTS.filter(layer => layer !== "engine"), ...EDITOR_APP_BACKENDS, EDITOR_APP_GENERATED];

const ALLOWED_LAYERS: Readonly<Record<string, readonly string[]>> = {
    "engine": ["engine"],
    "backends/cells": ["engine", "backends/cells"],
    "backends/pixels": ["engine", "backends/pixels"],
    "backends/gpu": ["engine", "backends/pixels", "backends/gpu"],
    [TERMINAL_INPUT]: ["engine", TERMINAL_INPUT],
    "hosts/terminal": ["engine", ...BACKENDS, TERMINAL_INPUT, "hosts/terminal"],
    "hosts/web": ["engine", ...BACKENDS, "hosts/web"],
    "hosts/desktop": ["engine", "hosts/desktop"],
    "hosts/server": ["engine", "hosts/server"],
    "editor project": ["engine", "editor project"],
    [EDITOR_PROTOCOL]: ["engine", "editor project", EDITOR_PROTOCOL],
    [EDITOR_MODEL]: EDITOR_MODEL_IMPORTS,
    "editor": ["engine", ...BACKENDS, "editor project", EDITOR_PROTOCOL, EDITOR_MODEL, "editor"],
    "editor launch": ["engine", ...BACKENDS, TERMINAL_INPUT, "hosts/web", "editor project", EDITOR_PROTOCOL, EDITOR_MODEL, "editor", "editor launch"],
    "editor desktop": ["engine", ...BACKENDS, "editor project", "hosts/desktop", "editor desktop"],
    [EDITOR_APP]: EDITOR_APP_IMPORTS,
    "editor app backend cells": ["engine", "backends/cells", EDITOR_APP, "editor app backend cells"],
    "editor app backend pixels": ["engine", "backends/pixels", EDITOR_APP, "editor app backend pixels"],
    "editor app backend gpu": ["engine", "backends/pixels", "backends/gpu", EDITOR_APP, "editor app backend gpu"],
    [EDITOR_APP_GENERATED]: ["engine", ...BACKENDS, TERMINAL_INPUT, "hosts/terminal", "hosts/web", "editor launch", EDITOR_APP, ...EDITOR_APP_BACKENDS, EDITOR_APP_GENERATED, "hosts/server"],
    "demo": ["engine", "demo"],
    "demo backend cells": ["engine", "backends/cells", "demo", "demo backend cells"],
    "demo backend pixels": ["engine", "backends/pixels", "demo", "demo backend pixels"],
    "demo backend gpu": ["engine", "backends/pixels", "backends/gpu", "demo", "demo backend gpu"],
    "demo launch": ["engine", ...BACKENDS, TERMINAL_INPUT, "hosts/terminal", "hosts/web", "demo", ...DEMO_BACKENDS, "demo launch"],
    "demo generated": ["engine", ...BACKENDS, TERMINAL_INPUT, "hosts/terminal", "hosts/web", "editor launch", "demo", ...DEMO_BACKENDS, "demo generated", "hosts/server"],
    "toolchain": ["engine", ...BACKENDS, TERMINAL_INPUT, "hosts/terminal", "hosts/web", "hosts/desktop", "editor project", EDITOR_PROTOCOL, EDITOR_MODEL, "editor", "editor desktop", "toolchain", "hosts/server"],
};

const UNSCHEDULED = "unscheduled";

const WRONG_DIRECTION_ALLOWLIST_REMOVED_IN_STEP: Readonly<Record<string, number | typeof UNSCHEDULED>> = {};
const WRONG_DIRECTION_ALLOWLIST = Object.keys(WRONG_DIRECTION_ALLOWLIST_REMOVED_IN_STEP);
const DEMO_LAUNCH_ENTRY = "index.ts";
const DEMO_BACKEND_FOLDER = "backend";
const DEMO_GENERATED_FOLDER = "generated";
const GENERATED_INPUT_ACTIONS_FILE = "inputActions.ts";
const GENERATED_CONFIG_FILE = "config.ts";
const GENERATED_BACKEND_FILE = /\.(cells|pixels|gpu)\.ts$/;
const EDITOR_LAUNCH_FOLDER = "launch";
const EDITOR_PROJECT_FOLDER = "project";
const EDITOR_DESKTOP_FOLDER = "desktop";
const EDITOR_MODEL_FOLDER = "model";
const EDITOR_APP_FOLDER = "app";
const EDITOR_APP_ROOT = path.join(SRC, "editor", EDITOR_APP_FOLDER);
const EDITOR_PROTOCOL_FILES = ["editorProtocol.ts", "editorProtocolGuards.ts", "editorProtocol.test.ts"];
const EDITOR_SOURCES = "src/editor/";
const ENGINE_BLUEPRINT_SOURCES = "src/engine/blueprints/";
const BLUEPRINT_RUNTIME = /^src\/engine\/blueprints\/(index|blueprintRuntime|blueprintTrace\w*)\.ts$/;
const GENERATED_MAIN_PREFIX = "main.";
const GENERATED_EDITOR_MAIN_PREFIX = "main.editor-";
const SIDE_EFFECT_FREE_ROOTS = [path.join(SRC, "engine"), path.join(SRC, "backends")];
const TOP_LEVEL_STATEMENT_ALLOWLIST: readonly string[] = [];
const LINE_BREAK = /\r?\n/;
const TRAILING_LINE_BREAK = /\r?\n$/;
const LENGTH_RULE_ROOTS = [SRC, DEMO, path.join(ROOT, "scripts"), path.join(ROOT, "bench")];
const GENERATED_FOLDER = "generated";
const WGSL_MODULE_SUFFIX = ".wgsl.generated.ts";
const MAX_SOURCE_LINES = 100;
const SOURCE_SCAN_TIMEOUT_MS = 60_000;
const LONG_FILE_REASONS: Readonly<Record<string, string>> = {
    "bench/boundsCascade.bench.ts": "bench: spawn helper, two cascade scenarios with modes, warm-up and report in one script",
    "bench/editorAppFrames.bench.ts": "bench: graph opening, scenario frame timing, gpu UI build, idle loop rate, screenshot and one child run per size",
    "bench/editorAppFrames/gpuUiBuild.ts": "bench: gpu UI build timing on steady frames and zoom steps, with glyph atlas, draw call, painter repaint and line encoding stats",
    "bench/idleSystems.bench.ts": "bench: fixture, system class factories, assertions, 4 scenario kinds, GC sampling and main",
    "bench/inflate.bench.ts": "bench: PNG IDAT extraction, synthetic texture generator and inflate vs zlib timing in one script",
    "bench/networkSnapshot.bench.ts": "bench: in-memory server and client setup, input helpers, snapshot recorder and report",
    "bench/physicsBroadphase/colliderSet.ts": "one growable SoA collider store class plus float rounding and array growth helpers",
    "bench/physicsBroadphase/crossCheck.ts": "broadphase correctness checks: brute-force pair and query comparison plus checksum",
    "bench/physicsBroadphase/enemyGrid.ts": "one uniform-grid broadphase contender class with its growable buffers",
    "bench/physicsBroadphase/swarmScene.ts": "one swarm-wave scene class with spawn and motion logic plus its spec factory",
    "bench/physicsCompound.bench.ts": "bench: timers, test systems, spawn helpers, sphere field driver, 4 scenes, CLI and tables",
    "bench/physicsSolver.bench.ts": "bench: spawn helpers, 4 stacking scenes, solver instrumentation, wake-tick case and report",
    "bench/prefabSpawn.bench.ts": "bench: spark component, hand-built vs prefab spawners, 4 scenarios, GC sampling and main",
    "bench/spatialIndex.bench.ts": "bench: workloads, cross-check and 6 benchmark groups (mutations, queries, frame, tuning, motion)",
    "bench/structural.bench.ts": "bench: fixture helpers and 9 structural-change scenarios (spawn, toggle, ECB, despawn) plus runner",
    "demo/3d/scripts/hud.ts": "one HUD system: stats text, pacing label, model preview, download progress and rate measuring",
    "demo/3d/scripts/modelControls.ts": "one controls system: rotate, scale, select, download, spawn queue and grid layout of models",
    "demo/audio/scripts/audioDemo.ts": "one demo system driving hum, beep, bus volume and readout, plus column specs and helpers",
    "demo/swarm/scripts/arena/starfield.ts": "one starfield system: spawns every star layer once under the anchor and drifts each star by its layer speed",
    "demo/swarm/scripts/audio/audioCues.ts": "one client cue system: augment offer and pick cues, the last-life heartbeat and the delayed new high score chime",
    "demo/swarm/scripts/audio/music.ts": "one client music system: track per phase, crossfades, game over fade, pause ducking and the music volume setting",
    "demo/swarm/scripts/augments/augmentPickSystem.ts": "one server system: applies pick, reroll and skip presses to the offer, lives, bombs and magazines, plus pick bursts",
    "demo/swarm/scripts/bosses/bossIntro.ts": "one HUD system: boss intro banner on a boss wave's arrival, with its blink and hold timing",
    "demo/swarm/scripts/bosses/hiveQueen.ts": "one server system: hive queen hover, swarmer broods and phase-two shot rings",
    "demo/swarm/scripts/bosses/juggernaut.ts": "one server system: juggernaut advance, telegraph, charge with wall stops or bounces, and weak point",
    "demo/swarm/scripts/bosses/twinLancers.ts": "one server system: twin lancer orbits, aimed volleys and enrage",
    "demo/swarm/scripts/combat/bulletHitSystem.ts": "one hit system: bullet overlaps in BVH order, armour, needle passes and explosive bursts with their kills",
    "demo/swarm/scripts/flow/gameFlowSystem.ts": "one server game flow state machine: solo and hosted runs, run options per player, restart, return to title and the gameplay scene load",
    "demo/swarm/scripts/player/playerShipSystem.ts": "one server system: one ship per connection with free spawn points, names, claims and ship model choice",
    "demo/swarm/scripts/player/shipCommandSystem.ts": "one client system turning held and pressed actions into the predicted ship command, mostly the press counters it carries",
    "demo/swarm/scripts/player/shipWeaponSystem.ts": "one predicted weapon system: fire cooldown, magazine refill, forward fan and rear shots with jitter, and bullet spawning",
    "demo/swarm/scripts/progress/progressSystem.ts": "one client system: loads saved progress, watches waves and boss defeats for unlocks and records high scores at game over",
    "demo/swarm/scripts/progress/saveDocuments.ts": "the eight save document descriptors (unlocks, high scores, lifetime stats, run options, tips, join addresses, settings, controls) with their validating decoders",
    "demo/swarm/scripts/ui/coop/coopMenu.ts": "one co-op menu system: opening from the title, spawning and closing the prefab, choosing the view and its focus",
    "demo/swarm/scripts/ui/hud/bannerLines.ts": "text builders for the four HUD banners: title controls and prompt, wave, augment choice and game over summary",
    "demo/swarm/scripts/ui/hud/hudBanner.ts": "one HUD part: which banner shows, its change key, and drawing the title, wave, augment choice and game over banners",
    "demo/swarm/scripts/ui/hud/tips.ts": "one tips system: picks the due tip from the run, shows it on the HUD row for its time and marks it seen",
    "demo/swarm/scripts/ui/pause/pause.ts": "one pause menu system: open, close, focus and confirm, settings hand-off, run requests, restart and quit",
    "demo/swarm/scripts/ui/settings/settingValues.ts": "one class syncing settings widgets with config values (submits, changes, refresh) plus helpers",
    "demo/swarm/scripts/ui/settings/settingsMenu.ts": "one settings menu system: open, close, focus, button clicks and the config and progress reset confirmation",
    "demo/swarm/scripts/ui/title/attract.ts": "one title system: spawns the attract formation and flies it in wings with a bob per rank",
    "demo/swarm/scripts/waves/waveSystem.ts": "one server wave system: intermissions, perimeter spawning by enemy share, boss waves with escorts and wave clears",
    "demo/tanks/scripts/arenaBlocks.ts": "one wall bounds resource with flat per-block bounds, a layout key, overlap lookup and a slab segment test, plus the system that fills it from the scene",
    "demo/tanks/scripts/art/artCanvas.ts": "one drawing surface class: blending, layers, outlines, hard and soft shadows, trimming and the finished sprite image",
    "demo/tanks/scripts/art/artParts.ts": "one part painter: colours, edge light, stripes, hard and smooth coverage, internal shadows and mirrored sides over the shapes",
    "demo/tanks/scripts/art/effectArt.ts": "one table of effect drawings (flash, smoke, blast, shock and debris) with their sheets, plus the spawn ring",
    "demo/tanks/scripts/art/plateArt.ts": "one set of interface plate drawings: panel, badge, bar and focus looks, plus the title logo",
    "demo/tanks/scripts/art/propArt.ts": "one set of prop drawings: crates with damage stages, shells and power-up badges with their icons",
    "demo/tanks/scripts/art/tankArt.ts": "one tank image builder: body, damage, tracks, rim, shield, wreck and hit flash from a blueprint",
    "demo/tanks/scripts/art/tankBlueprints.ts": "one table of the five tank blueprints with their shared track, gun, hatch and bolt parts",
    "demo/tanks/scripts/art/tanksArt.ts": "one resource caching every drawn image at the current scale, with the step-by-step arena drawing",
    "demo/tanks/scripts/art/wallParts.ts": "one table of wall top dressings, one per arena theme, with their shared segment helpers",
    "demo/tanks/scripts/audio/musicSystem.ts": "one client system driving the music player: track per run phase or online match, the intense track near a win, stings and pause and sting ducking",
    "demo/tanks/scripts/bots/botPaths.ts": "one bot path resource: the free-cell grid from the arena walls, cached distance fields per target cell and a look-ahead waypoint down the field",
    "demo/tanks/scripts/bots/tankBotSystem.ts": "one bot system: vulnerable targets, sight checks, paths around walls with wandering when stuck, regrouping, turn and drive by style, and aimed shots after an aim hold",
    "demo/tanks/scripts/components.ts": "the replicated tank, shell, crate and round components with their alive, protected and expired helpers, plus the wall and offline markers",
    "demo/tanks/scripts/flow/gameFlowSystem.ts": "one server run flow state machine: run requests, stage loads, kill scoring, stage clear, game over, victory and the free-for-all scene",
    "demo/tanks/scripts/fx/crateEventsSystem.ts": "one client system for crate hits and breaks: debris bursts, splinter piles, sounds and the flash and wobble of a hit crate",
    "demo/tanks/scripts/hud/bannerSystem.ts": "one HUD banner system: which banner shows and its text for the free-for-all winner, stage intro and stage clear",
    "demo/tanks/scripts/hud/hudSystem.ts": "one HUD score system: player and bot kill counts and the goal or run score, in free-for-all and solo formats",
    "demo/tanks/scripts/look/lookSystem.ts": "one look system: tank facing with hit flash, wreck and spawn protection blink, crate damage tint and hit flash, and hidden expired shells",
    "demo/tanks/scripts/shellFlightSystem.ts": "one predicted shell system: steps with wall bounces, the nearest touched tank or crate per shell and kill credit to the shooter",
    "demo/tanks/scripts/tankDriveSystem.ts": "one predicted drive system: turning and driving from input, the respawn wait, and per-axis collision against walls and other tanks",
    "demo/tanks/scripts/ui/pause/pauseMenuSystem.ts": "one pause menu system: open, close, focus and confirm, the stage note, restart, quit to title and quit",
    "demo/tanks/scripts/ui/records/recordsMenuSystem.ts": "one records menu system: open over the hidden title panel, close, difficulty paging, the reset confirm hand-off and the table texts",
    "demo/tanks/scripts/ui/settings/settingWidgets.ts": "one class syncing settings widgets with config values (apply, step, toggle, refresh) plus setting lookup helpers",
    "demo/tanks/scripts/ui/settings/settingsMenuSystem.ts": "one settings menu system: open over the hidden return panel, close, widget actions, value steps and the config reset",
    "demo/tanks/scripts/ui/skin/uiSkinSystem.ts": "one system drawing plates behind panels, badges and the focused button and taking over their boxes",
    "demo/widgets/scripts/galleryTree.ts": "one tree view system: drops, key moves, renames, node menu actions, saved edits and status",
    "demo/widgets/scripts/galleryTreeSource.ts": "one 10k-node tree source class with move, rename, add, remove and saved edits replay",
    "scripts/appIconDrawing.ts": "icon drawing: rounded tile, cell motif with gaps, grid lines and PNG, ICO and ICNS file writing",
    "scripts/audio/chipSynth.ts": "script: band-limited oscillators, the instrument note renderer with envelope, vibrato and filter, the wrapping loop buffer and the music writer",
    "scripts/checkDemoFrameHashes.ts": "script: deterministic runtime, frame hashing presenters and recorders, cases, baseline compare",
    "scripts/checkFrameHashes.ts": "script: renders monkey mesh frames, hashes them and compares against a baseline file",
    "scripts/compareUiBackends.ts": "script: options, adapter attempts in order, skips, fixture comparison with its stats and PNGs, and the run with its display",
    "scripts/swarm/balance/bot.ts": "balance bot: reaction-delay queue, led aim with wandering error and bomb rules over the steering",
    "scripts/swarm/balance/cliOptions.ts": "balance CLI: defaults, flag parsing, seed, ship, difficulty, policy and skill lists into run jobs",
    "scripts/swarm/balance/perception.ts": "one perception class reading ship, arena, enemies, dashers, bosses and shots into the bot's threat field",
    "scripts/swarm/balance/runPlayer.ts": "one run driver: per-frame bot or augment choice, hit and boss recording, and the run result",
    "scripts/swarm/balance/steering.ts": "one steering class: nearby threats, desired direction with walls and boss strafe, candidate scoring",
    "scripts/marble/music.ts": "script: instruments, drum bars, melodies and arrangements of the five marble music loops",
    "scripts/swarm/music.ts": "script: instruments, drum bars, melodies and arrangements of the three swarm music loops plus their renderer",
    "scripts/swarm/sounds.ts": "script: tuning constants and recipes for the generated swarm sound effects",
    "scripts/tanks/balance/cliOptions.ts": "balance CLI: defaults, flag parsing, seed, stage, difficulty and policy lists into run jobs",
    "scripts/tanks/balance/perception.ts": "one perception class reading the player, bots, shells and crates into a delayed frame history with bot velocities",
    "scripts/tanks/balance/policies/skilledPlan.ts": "one plan scorer: candidate drive simulation, shell dodging, lane aim, line of fire with hunting, range and exposure terms",
    "scripts/tanks/balance/policies/skilledPolicy.ts": "skilled policy: delayed sight with extrapolation, target choice, shell watch, candidate pick and simulated-hit firing",
    "scripts/tanks/balance/runPlayer.ts": "one run driver: per-frame policy input, stage begin and end detection across a campaign, and the stage results",
    "scripts/tanks/music.ts": "script: instruments, drum bars, melodies and arrangements of the tanks music loops and stings",
    "scripts/tanks/sounds.ts": "script: tuning constants and recipes for the generated tanks sound effects",
    "scripts/uiBackends/editorUiFixtures.ts": "script: boots the editor and steps through the workspace, menu, graph, typing, zoom, context menu and canvas font fixtures",
    "scripts/uiBackends/harnessPage.ts": "harness page: fixture decoding, a real GpuFrame and UiGpuDrawing on the WebGPU device, read-back and the adapter report",
    "scripts/uiBackends/harnessRun.ts": "harness run: page and main bundling, fixture files, the Electron child with its switches and the read report",
    "src/backends/cells/2d/spriteCellPassSystem.ts": "one sprite pass system plus its stats bookkeeping, mostly imports and setup",
    "src/backends/cells/2d/spriteCellRasterizer.ts": "one sprite half-block rasterizer class: frame setup, blit, clipping and paint-over",
    "src/backends/cells/3d/meshCellPassSystem.ts": "one mesh cell pass system: setup, draw and teardown, mostly imports and wiring",
    "src/backends/cells/canvas/canvasCellPresenter.ts": "one canvas presenter class: geometry, diffing, run filling and glyph caching share state",
    "src/backends/cells/cellCameraSizingSystem.ts": "one sizing system with per-target size tracking and cleanup",
    "src/backends/cells/cellRenderSystemGroup.ts": "one render group: background style, per-target rendering, camera errors and enable state",
    "src/backends/cells/screenBuffer.ts": "one screen buffer class: per-cell arrays with many blit, set, merge and frame export operations",
    "src/backends/cells/uiCellPassSystem.ts": "one UI cell pass system: box glyph table, fill, border, text and caret drawing",
    "src/backends/gpu/2d/gpuSpriteAtlas.ts": "sprite atlas with its entry and shelf-packed page classes: placement, upload, eviction and rebuild",
    "src/backends/gpu/2d/gpuSpritePassSystem.ts": "one sprite pass system: culling, snapping, instance upload, page runs and pipeline share state",
    "src/backends/gpu/gpuFrame.ts": "one frame class managing canvas, scene targets, HDR targets, scene pass and submission",
    "src/backends/gpu/gpuHdrTargets.ts": "one HDR target class: scene and bloom level textures with their bind groups, plus helpers",
    "src/backends/gpu/gpuInstanceBatcher.ts": "one instance batcher class: count, layout and lookup of per-mesh instance batches",
    "src/backends/gpu/gpuMaterialCache.ts": "one material cache class: uniform upload, texture and sampler bind groups and eviction, plus its sampler descriptor",
    "src/backends/gpu/gpuMeshPassSystem.ts": "one mesh pass system: camera, lights, instance batching, LOD selection and draw share state",
    "src/backends/gpu/gpuOverlayPass.ts": "one overlay pass class: whole-frame and dirty-tile texture upload plus draw",
    "src/backends/gpu/gpuOverlayUploadPlan.ts": "one class merging dirty tiles into upload rectangles with a growable rect buffer",
    "src/backends/gpu/gpuPipelineCache.ts": "one pipeline cache class: fallback pipelines and async-compiled custom shader pipelines with eviction",
    "src/backends/gpu/gpuPostProcessPass.ts": "one post-process pass: bloom prefilter, down/upsample chain and composite draws",
    "src/backends/gpu/gpuPostProcessPipelineCache.ts": "one cache class for the 4 post-process pipelines with frame-based eviction",
    "src/backends/gpu/gpuSceneLightPacking.ts": "scene light packing into the shader layout: ambient, hemisphere and per-kind light shapes, with a 30-line offset import",
    "src/backends/gpu/gpuShadowFit.ts": "one directional shadow fit class: view sphere, texel-snapped light box, caster depth range and light matrix",
    "src/backends/gpu/gpuShadowFrustum.ts": "one spot shadow frustum class: aim, emitter culling, caster acceptance and perspective light matrix",
    "src/backends/gpu/gpuShadowPass.ts": "one shadow pass class: map planning, slot claiming, caster batching, LOD, upload and encode",
    "src/backends/gpu/gpuTextureCache.ts": "one texture cache class with mip upload and white fallback texture",
    "src/backends/gpu/index.ts": "barrel re-exporting the gpu backend public API, export lists only",
    "src/backends/gpu/shaders/basicLitShader.ts": "binding and layout constants plus the values filling the lit surface prelude's WGSL placeholders",
    "src/backends/gpu/shaders/postProcessShader.ts": "tone mapping and bloom constants plus the values filling the post-process WGSL placeholders",
    "src/backends/gpu/testing/fakeGpuDevice.ts": "test double: fake buffer, texture, shader, render pass, encoder, queue and device classes",
    "src/backends/gpu/testing/uiGpuFrameCapture.ts": "test support: capturing a CPU frame beside its gpu instances and textures, and the look-alike report with glyph and wire ink",
    "src/backends/gpu/testing/uiGpuLookAlike.ts": "test support: corner, line and rounding masks, tolerance and one look-alike comparison writing its diff image",
    "src/backends/gpu/testing/uiGpuReferenceRaster.ts": "test support: instance decoding and TypeScript twins of the UI shader's coverage and texel helpers, plus the raster loop",
    "src/backends/gpu/ui/uiGlyphAtlas.ts": "one glyph atlas class: tables per glyph set and size, padded shelf packing, growth, eviction and strip uploads",
    "src/backends/gpu/ui/uiGpuDrawing.ts": "one UI drawing class: pipelines per format, frame uniforms, instance buffer, glyph atlas texture, bind group, texture binders, uploads and a draw per texture batch",
    "src/backends/gpu/ui/uiGpuImageTextures.ts": "one texture cache class for UI images and painter textures: upload on change, bind group per texture and eviction by last use over a byte budget",
    "src/backends/gpu/ui/uiGpuInstanceBuilder.ts": "one instance builder class placing every gpu-drawn command kind: shapes, glyphs, images, the painters its encoders take, box paint, lines and painter textures, in draw-list order",
    "src/backends/gpu/ui/uiGpuInstances.ts": "UI instance format: word offsets, kind and edge bits, colour packing and one growable instance buffer class",
    "src/backends/gpu/ui/uiGpuPainterTextures.ts": "painter texture class and its cache: painting a painter on the CPU into a texture of its area, reused while its content version and size stay",
    "src/backends/gpu/ui/uiGpuPassSystem.ts": "one UI pass system: the UI systems it brings, the drawn frame it compares, building instances and handing them to the frame",
    "src/backends/pixels/2d/spritePixelPassSystem.ts": "one sprite pass system plus its stats bookkeeping, mostly imports and setup",
    "src/backends/pixels/pixelCameraSizingSystem.ts": "one sizing system with per-target size tracking and cleanup",
    "src/backends/pixels/canvas/canvasPixelPresenter.ts": "one canvas presenter class: image reuse, resize notification and putting only the changed area of a frame",
    "src/backends/pixels/pixelFramebuffer.ts": "one framebuffer resource: color, depth and drawn-tile tracking with depth-tested writes and blends, partial redraws and clearing only the tiles drawn",
    "src/backends/pixels/pixelRenderSystemGroup.ts": "one render group: per-target rendering, camera errors, backlog registration, enable state, and skipping or partly redrawing unchanged frames",
    "src/backends/pixels/uiPixelPassSystem.ts": "one UI pixel pass system: snapping each command and handing it to the shape, glyph, image or painter drawing, limited to the redrawn area",
    "src/backends/pixels/uiPixelDrawnCommands.ts": "one class keeping the last drawn UI commands: copying them, matching them in order against the new list and the pixel bounds of each kind",
    "src/editor/app/scripts/hierarchyPanel.ts": "one hierarchy panel system: tree source, drop and key handlers, search, entity count and create button",
    "src/editor/app/scripts/editorAppProject.ts": "the app's project resource: session, workspace host, play, input, notices, prompts, dialogs, commands, Scene views, Game view aspect, blueprint debugging and closing",
    "src/editor/app/scripts/clientGameViews.ts": "one system keeping a Game tab per multiplayer Play client: dock panels opened and closed, their parts, frames and the focus request",
    "src/editor/app/scripts/sceneOverlayLines.ts": "Scene view overlay drawn as lines: selection bounds, collider wireframes and each gizmo handle shape",
    "src/editor/app/scripts/projectSessionOpening.ts": "the app's project opener: picking the page, provided or relayed host, pairing with a shared server and opening the session",
    "src/editor/app/scripts/editorAppBlueprints.ts": "the app's blueprint graphs: editors bound to the workspace, open, reveal a node, show, close, a canvas controller per graph forgotten when its graph closes, the look, the pending palette and framing, the debug session and reports through the project server, and the zoomed layers' scale and view",
    "src/editor/app/scripts/blueprintCanvasInput.ts": "one input system routing pointer presses, moves, releases, wheel zoom and window blur to the shown blueprint canvas, holding a drag until every button is up and naming the input value under a press",
    "src/editor/app/scripts/blueprintLiteralEditor.ts": "one system editing an input value on its node: the text field row over the value, kept in place while zooming and panning, committed by Enter or leaving it and dropped by Escape, plus its Escape key handler",
    "src/editor/app/scripts/blueprintLiteralPicker.ts": "one system picking an asset or entity input on its node: the picker row over the value, the choices loaded for the pin's type, the chosen pick committed and the row closed when its popup closes or the edited value goes away",
    "src/editor/app/scripts/blueprintViewTestHarness.ts": "test world for the blueprint view: its systems in the app's order, the scene, Inspector and optional Hierarchy panels, a fake workspace whose reports come from the test graph, and settling",
    "src/editor/app/scripts/toolbarMenus.ts": "one system for every toolbar-style menu button (Steps, target, aspect, blueprint graph): each kind's text, problem and entries, the open menu it follows and the choice it runs",
    "src/editor/app/scripts/sceneViewInput.ts": "one input system routing pointer, wheel, key and focus events to the Scene view under or holding the pointer",
    "src/editor/desktop/animationSmokeSteps.ts": "animation smoke fixtures: sheet, clip, scene and Aseprite file texts plus the preview and clip-choice steps",
    "src/editor/desktop/audioSmokeFlow.ts": "one audio smoke flow: clip panes, preview and preload checks and in-game playback with their selectors",
    "src/editor/desktop/configAssetSmokeFlows.ts": "two config asset smoke flows: create, schema key add and remove, regenerated config and type error notices",
    "src/editor/desktop/dockSmokeFlows.ts": "two docking smoke flows: tab moves and floating windows, with popup blocking and bounds checks",
    "src/editor/desktop/editorSmokeSteps.ts": "selectors, chords, command ids and menu, dock and template steps shared by every editor smoke flow",
    "src/editor/desktop/inputMapSmokeFlow.ts": "one input map smoke flow: gamepad bindings, project file scripts and saved binding checks",
    "src/editor/desktop/inspectorSmokeFlows.ts": "three inspector smoke flows (systems, tween preview, curve editor) sharing component and field steps",
    "src/editor/desktop/main.ts": "Electron main entry: module-level window and smoke state shared by protocol, zoom, dock windows, crash handling and smoke run",
    "src/editor/desktop/menuSmokeFlows.ts": "three smoke flows for menus, the command palette and the undo history panel",
    "src/editor/desktop/panelSmokeFlows.ts": "two panel smoke flows: console filtering and data asset editing",
    "src/editor/desktop/projectServer.ts": "project HTTP server class with ~40 routes, file watching and rebuilds, plus its request parsing helpers",
    "src/editor/desktop/projectShareListener.ts": "node http adapter for the share: request and streamed response conversion, the listen call and a dist file responder",
    "src/editor/desktop/projectSharing.ts": "share startup for the three hosts: flag names, outside addresses, the printed banner and renewed codes",
    "src/editor/desktop/projectShare.ts": "one class in front of the project server for other machines: pairing codes, bearer tokens and the local or remote split",
    "src/editor/desktop/projectSettingsSmokeFlows.ts": "two smoke flows driving project settings: multiplayer play clients and the build window",
    "src/editor/desktop/projectSmokeFlows.ts": "seven smoke flows sharing one created project (new, create menu, console stacks, animation, settings, open)",
    "src/editor/desktop/projectToolchain.ts": "bun lookup and toolchain runs for a project: generate, blueprint report, editor build, target report and packaging with report guards",
    "src/editor/desktop/sceneEditingSmokeFlows.ts": "six scene editing smoke flows: pivot, snap, entity templates, sprite pattern, local/global and scene tabs",
    "src/editor/desktop/sceneViewSmokeFlows.ts": "two scene view smoke flows: multiple scene views and scene overlay frames, with camera and overlay probes",
    "src/editor/desktop/smokeUi.ts": "SmokeUi driver class plus the DOM query scripts only it evaluates",
    "src/editor/desktop/toolchainServerClient.ts": "toolchain server connection and client classes: request queueing, replies and restarts on source changes",
    "src/editor/desktop/toolchainServerProtocol.ts": "toolchain server wire protocol: request/reply types, parsers and a record reader",
    "src/editor/desktop/viewportSmokeFlows.ts": "one floating viewports smoke flow: canvas fit, drawing, game input and minimized scene views",
    "src/editor/desktop/viewportSmokeSteps.ts": "viewport smoke steps shared by dock, viewport, scene view and settings flows: fit, drawing, picking, frames",
    "src/editor/editorProtocol.ts": "editor wire protocol types: ~46 request types, their results and the event and message unions, data shape not logic",
    "src/editor/editorProtocolGuards.ts": "runtime guards validating every editor request, event and message, with their field checks",
    "src/editor/launch/editorPage.ts": "editor start-page controller: folder picking, project create/open, build and launch flows, UI strings",
    "src/editor/launch/editorViewport.ts": "viewport classes for each backend (pixel, cell, bitmap, gpu) plus their factories",
    "src/editor/launch/projectEditorWorker.ts": "worker entry: world startup with editor backend, file, scene view and network channels",
    "src/editor/launch/projectRunner.ts": "ProjectRunner class: session start, reload, client sessions and scene view slots",
    "src/editor/launch/projectWorkerSession.ts": "worker session class plus its scene view open/close helpers",
    "src/editor/launch/sceneViewChannel.ts": "scene view endpoint and channel: frame flow control for cell, pixel and bitmap frames",
    "src/editor/launch/sessionAudio.ts": "one class forwarding session audio and closing it when play stops",
    "src/editor/launch/sessionDisplays.ts": "session display classes for each backend (pixel, cell, bitmap, gpu) over one shared base",
    "src/editor/launch/startScreen.ts": "start screen class: recent projects list and action buttons",
    "src/editor/launch/terminalInputEncoder.ts": "xterm input encoding: escape tables for keys, modifiers and SGR mouse, plus the encoder class",
    "src/editor/model/audioClipPreview.ts": "one class for playing audio clip previews through Web Audio",
    "src/editor/model/blueprintDebugSession.ts": "one blueprint debug session class: per-graph watch, debug entity and breakpoints sent in order and again after a restart, and its trace queries",
    "src/editor/model/blueprints/blueprintCanvasController.ts": "one blueprint canvas controller class: clicks and double-clicks, input value clicks, node moves, marquees, pans, pending wires with detach and palette drops",
    "src/editor/model/blueprints/blueprintEditor.ts": "one open blueprint class: versioned load and save with its save listeners, reload when clean, changed-on-disk warning, removal from disk and its background work",
    "src/editor/model/blueprints/blueprintEditors.ts": "one class for the open blueprints: open or focus, close asking to save, active path, save all repeated until nothing is dirty, disk change routing, closing graphs whose file was removed and renames passed on after a save",
    "src/editor/model/blueprints/blueprintGraphEditing.ts": "one graph editing base class: file state, the shown graph's projection, document and layout, selection, undoable edits and the report feed",
    "src/editor/model/blueprints/blueprintPaletteTree.ts": "the palette tree: entries grouped by browse path, single-leaf groups collapsed, the rows shown at a path with its back row, and each entry's search group",
    "src/editor/model/blueprints/blueprintTestGraph.ts": "test graph fixtures: the pins of each test node type, the test palette with its known components and systems, the sample, literals and interop graphs and their reports",
    "src/editor/model/blueprints/index.ts": "barrel re-exporting the blueprint editor model's public API, export lists only",
    "src/editor/model/codeOutline.ts": "source outline scanner: comment/string masker, class and schema-call detection, grouping",
    "src/editor/model/colliderGizmos.ts": "wireframe geometry for box, sphere and capsule collider gizmos",
    "src/editor/model/commandRegistry.ts": "command registry: shortcut parsing and display, Command class and the registry class",
    "src/editor/model/consoleLog.ts": "console entry filtering, collapsing and counting plus the bounded log class",
    "src/editor/model/curveEditing.ts": "pure curve editor math: presets, graph geometry, hit testing, key edits and curve file IO",
    "src/editor/model/dataAssetDrafts.ts": "pure data asset draft functions: field change detection, dirty state, paths and grouping",
    "src/editor/model/editorCameraMath.ts": "vector and quaternion math plus orbit, fly, dolly, pan and focus camera moves",
    "src/editor/model/editorClient.ts": "editor request client class with its timeout and error classes",
    "src/editor/model/editorRefresh.ts": "editor refresh scheduler class plus a coalescing timer helper class",
    "src/editor/model/editorWorkspace.ts": "workspace class with ~100 methods: selection, undoable entity/component edits, prefabs, play",
    "src/editor/model/entityTemplates.ts": "component values for 8 new-entity templates, data more than logic",
    "src/editor/model/fieldValueText.ts": "text formatting and parsing for every field kind: numbers, vectors, euler, colors, assets, json",
    "src/editor/model/fileUndo.ts": "file tree snapshots plus three undoable file commands and an observed file wrapper",
    "src/editor/model/imageExtraction.ts": "inline image and pattern file conversion: formats, paths and undoable extract/inline commands",
    "src/editor/model/inputMapDraft.ts": "input map draft model: parsing, binding kinds for keys and gamepad, edits and validation",
    "src/editor/model/networkPlaySessions.ts": "one class running networked play: server and client sessions, views and mode changes",
    "src/editor/model/projectFiles.ts": "project path helpers, file kind table and project tree building, many small pure functions",
    "src/editor/model/projectManifestEdits.ts": "project manifest draft: parse into fields, write back preserving unknown keys, validate",
    "src/editor/model/projectThumbnails.ts": "thumbnail cache class plus a software mesh thumbnail rasterizer and image downscaling",
    "src/editor/model/projectSceneView.ts": "one scene view sink class turning cell, pixel and bitmap frames into shown frames, with bitmap checks",
    "src/editor/model/projectStart.ts": "one start flow class: launched, shared, typed and paired opens, recent projects and what the screen shows",
    "src/editor/model/projectWorldSession.ts": "one session class: open, start, failure handling, frame, event, request and input routing, target switching and the serialized reload queue of the edited project's world",
    "src/editor/model/projectWorldFrames.ts": "one frame source class: shown, repeated and replaced frames, first-shown acknowledgement, surface and new frame listeners, plus surface helpers",
    "src/editor/model/projectWorldWorker.ts": "one worker class: start handshake, frame, failure and scene view message routing, input, network session messages and disposal",
    "src/editor/model/resourceUndo.ts": "three resource undo commands: field change, presence toggle and data asset contents",
    "src/editor/model/sceneDocuments.ts": "one class owning scene and prefab tabs: open, save, save-as, additive load, rename handling and reloads from disk",
    "src/editor/model/sceneHierarchy.ts": "hierarchy row builder: scene grouping plus flattening entity trees into rows",
    "src/editor/model/sceneTabs.ts": "two generic classes, SceneTab and SceneTabs, plus scene entry path helpers",
    "src/editor/model/sceneGizmos.ts": "gizmo handle types plus building, hit testing and comparing move, rotate and scale handles",
    "src/editor/model/sceneViewCamera.ts": "one Scene view camera class: adopting, panning, orbiting, flying, focusing, storing and sending the editor camera",
    "src/editor/model/sceneViewController.ts": "one Scene view controller class shared by the DOM editor and the app: view info, overlay, input and drops",
    "src/editor/model/sceneViewGestures.ts": "one gesture state machine: camera drags, pending clicks, gizmo drags, hover and fly keys",
    "src/editor/model/sceneViewLink.ts": "one function linking a scene view sink to a worker port, with its port, sink and option types",
    "src/editor/model/sourceMaps.ts": "source map VLQ decoder, SourceMap lookup class and stack trace frame rewriting",
    "src/editor/model/transformMath.ts": "about 20 small matrix, snapping and gizmo axis helpers for transform editing",
    "src/editor/model/undoStack.ts": "entity refs, stored value encoding, 7 undo command classes and the undo stack itself",
    "src/editor/model/viewProjection.ts": "about 25 small projection, overlay scaling and screen geometry helpers",
    "src/editor/page/addComponentPopup.ts": "add-component popup class plus the grouping and filtering of addable component schemas",
    "src/editor/page/animationClipFieldEditor.ts": "one field editor class for picking an animation clip, with clip option helpers",
    "src/editor/page/animationPreview.ts": "animation preview player class, sprite and text frame stages, and their file loaders",
    "src/editor/page/buildWindow.ts": "build window UI class: per-target rows with build/package actions and console output",
    "src/editor/model/buildWindowModel.ts": "build window model class plus text formatting for feature reports and console lines",
    "src/editor/page/choicePopup.ts": "one popup function for choosing from a filtered list, with keyboard handling",
    "src/editor/page/commandPalette.ts": "command palette: fuzzy ranking of entries plus the popup UI",
    "src/editor/page/compoundFieldEditors.ts": "two field editor classes for list and struct fields",
    "src/editor/page/consoleView.ts": "one console view class rendering filtered rows with search and level toggles",
    "src/editor/page/curveEditorTestHarness.ts": "test harness: fake document, element and canvas for curve editor tests",
    "src/editor/page/curveFieldView.ts": "one view class showing a curve field inline or from a curve file",
    "src/editor/page/curveGraph.ts": "one canvas curve graph class: pointer drags, key edits, presets and drawing passes",
    "src/editor/page/dataAssetsView.ts": "one data assets panel class: listing, draft editing, save/revert and disk change handling",
    "src/editor/page/dialogs.ts": "modal shell plus three independent dialogs: text prompt, save path and choice",
    "src/editor/page/dockArea.ts": "one dock area class laying out split stacks and tabs with pointer resizing",
    "src/editor/page/dockView.ts": "one docking class with ~60 methods: layout, tabs, floating windows, drag and drop",
    "src/editor/page/dom.ts": "grab bag of small DOM helpers: element creation, type guards, storage and pointer capture",
    "src/editor/page/editorCommands.ts": "registration of ~75 editor commands in 12 categories, with their disabled-reason strings",
    "src/editor/page/editorCommandsTestHarness.ts": "test support for the editor command suites: fake editor, scenes and workspace plus menu lookups",
    "src/editor/page/editorMenus.ts": "menu definitions: menu bar plus about 10 context menus built from editor commands",
    "src/editor/page/editorPanels.ts": "dock panel tables (titles, minimums, homes) and the default layout, data more than logic",
    "src/editor/page/editorShell.ts": "editor shell class with ~60 methods: dock, scene and client views, windows, keys and dialogs",
    "src/editor/page/editorToolbar.ts": "toolbar builder and status view class plus play state and title text",
    "src/editor/page/fieldEditorBase.ts": "field editor base class plus shared input, select, scrub and stepper helpers",
    "src/editor/page/fieldEditors.ts": "ten built-in field editor classes (number, vector, rotation, color, enum, json...) and factory",
    "src/editor/page/floatingWindows.ts": "browser popup window class and its host, with stylesheet copying and bounds clamping",
    "src/editor/page/hierarchyView.ts": "one hierarchy tree view class: rows, selection, keyboard, context menu and drag reparenting",
    "src/editor/page/inspectorView.ts": "inspector view class plus a per-component view class with fields, menus and add popup",
    "src/editor/page/meshPreview.ts": "mesh orbit preview class plus mesh facts and image painting helpers",
    "src/editor/page/popupMenu.ts": "one popup menu function with submenus and keyboard navigation",
    "src/editor/page/projectPreview.ts": "project file preview class dispatching to image, mesh, text, audio and animation previews",
    "src/editor/model/projectSettingsModel.ts": "project settings model class: manifest, input map and network drafts with load and save",
    "src/editor/page/projectSettingsTabs.ts": "four independent settings tabs (manifest, input map, render, network) plus binding capture",
    "src/editor/page/projectSettingsWindow.ts": "project settings window class: tabs, save/discard on close",
    "src/editor/page/projectView.ts": "one project browser class with ~50 methods: grid, breadcrumbs, thumbnails, file ops, drag",
    "src/editor/page/referenceFieldEditors.ts": "two field editor classes for entity and asset references with drop support",
    "src/editor/page/sceneTabsView.ts": "one view class rendering scene tabs and the prefab breadcrumb",
    "src/editor/page/sceneView.ts": "one DOM Scene view class: canvas events and frames over the shared controller, plus its overlay drawing",
    "src/editor/page/settingsForm.ts": "small form helpers (row, inputs, select, datalist) plus a string list editor class",
    "src/editor/page/settingsView.ts": "settings panel class plus a resource view class, with live polling while playing",
    "src/editor/project/blueprintReportApi.ts": "blueprint report API contract: the route, request, pin, node, palette entry, problem and report types with the known components and systems, and their guards",
    "src/editor/project/directoryHandleProjectFileSystem.ts": "one polling project file system class over File System Access handles",
    "src/editor/project/editorSettings.ts": "editor settings types, target list and their validators and parser",
    "src/editor/project/editorUiHooks.ts": "flat list of about 60 data-attribute name constants, data not logic",
    "src/editor/project/httpProjectFileSystem.ts": "one HTTP-backed project file system class with its options and event source",
    "src/editor/project/projectFileSource.ts": "one class serving project files to the worker over a message channel with caching",
    "src/editor/project/projectServerApi.ts": "project server API contract: route constants, about 30 request/result types and guards",
    "src/editor/project/projectServerClient.ts": "one client class with a typed fetch method per project server endpoint",
    "src/editor/project/serverEvents.ts": "one reconnecting server-sent event stream class with its fetch-like types",
    "src/editor/world/consoleForwarding.ts": "console argument formatting and stack capture helpers plus the forwarder class",
    "src/editor/world/editorViews.ts": "one class managing editor camera, scene view targets, view info and entity picking",
    "src/editor/world/editorWorldService.ts": "one class handling every editor request: edits, play modes, scenes, prefabs, tweens, frame loop",
    "src/editor/world/entityEditing.ts": "entity structure edits: add/remove components, create, rename, enable and destroy with descendants",
    "src/editor/world/entityInspection.ts": "about 20 read-only helpers describing entities, hierarchy and field values",
    "src/editor/world/fieldEditing.ts": "component field editing: edit preparation, decoding, assignment and change marking",
    "src/editor/world/hierarchyEditing.ts": "parent/child linking, reparenting with world matrix preservation and duplication",
    "src/editor/world/prefabEditing.ts": "one PrefabLibrary class: instantiate, sync, overrides, revert and apply",
    "src/editor/world/prefabOverrides.ts": "prefab override diff: per-component field comparison through a document view",
    "src/editor/world/sceneMembership.ts": "one class tracking which roots belong to which loaded scene",
    "src/editor/world/service/editorServiceTestHarness.ts": "test harness: probe systems, message pipe, world setup and a dozen async test helpers",
    "src/editor/world/settingsInspection.ts": "resource and settings inspection: listing, details, defaults and field assignment",
    "src/editor/world/systemIntrospection.ts": "query access recorder class plus system and query description helpers",
    "src/editor/world/viewMath.ts": "about 15 small 4x4 matrix, projection and ray-box helpers",
    "src/engine/animation/asepriteSpriteAnimation.ts": "Aseprite sheet JSON importer: about 35 key constants and per-field validating decoders",
    "src/engine/animation/easeCurveFile.ts": "ease curve file format: schema field types, decode, encode and migration",
    "src/engine/animation/easing.ts": "Ease enum and about 30 one-line easing functions in a lookup table",
    "src/engine/animation/frameClipFile.ts": "shared frame clip JSON decoders (frames, durations, loop) and migration helper",
    "src/engine/animation/index.ts": "barrel file re-exporting the animation module, no logic",
    "src/engine/animation/spriteAnimationFile.ts": "sprite animation file format: source types, about 20 key constants and validating decoders",
    "src/engine/animation/tweenSchemas.ts": "about 18 near-identical tween component schema entries, declarative data",
    "src/engine/assets/image/deflate.ts": "DEFLATE encoder: stored and fixed-Huffman blocks, code tables and a bit writer",
    "src/engine/assets/image/inflate.ts": "DEFLATE decoder: one Inflater class, its format constants and Huffman table building",
    "src/engine/assets/image/jpeg.ts": "baseline JPEG decoder: one decoder class with its Huffman table, bit reader and inverse DCT",
    "src/engine/assets/image/jpegEncoder.ts": "baseline JPEG encoder: one encoder class with its Huffman codes, bit writer, forward DCT and standard tables",
    "src/engine/assets/image/png.ts": "PNG decoder and encoder: chunks, header, scanline unfiltering, color conversion, CRC",
    "src/engine/assets/meshCache.ts": "binary mesh cache file format: header layout, encode and decode",
    "src/engine/audio/audioPlayback.ts": "one resource class holding bus gains, voice computation, clip fetching and command recording",
    "src/engine/audio/audioSystem.ts": "one system syncing listeners, sources and one-shots to voices with slot bookkeeping",
    "src/engine/blueprints/blueprintDecoding.ts": "one blueprint document decoder class: component, variables, settings, nodes, links and functions, each error naming its key",
    "src/engine/blueprints/blueprintFile.ts": "the blueprint file format: its migrations, parsing, the document as JSON with its functions, and the canonical file text",
    "src/engine/cameraControllers/3d/flyCameraSystem.ts": "one fly camera system: key and pointer handling, move, look and zoom",
    "src/engine/core/app.ts": "App class owning worlds and the multi-step quit sequence",
    "src/engine/core/componentStore.ts": "one SoA column class: component objects, their Float32 row block and per-block change stamps",
    "src/engine/core/debugWorld.ts": "World subclass adding system error handling and update order logging",
    "src/engine/core/entityArchetype.ts": "one archetype class: entity rows over column stores, row moves, enable state and occupancy watchers",
    "src/engine/core/entityArchetypeMap.ts": "one class caching archetypes by sorted type ids with add/remove edges",
    "src/engine/core/entityCommandBuffer.ts": "one class recording deferred entity operations and playing them back in batches",
    "src/engine/core/entityManager.ts": "one class with the full entity and component CRUD API, about 20 methods",
    "src/engine/core/entityQuery.ts": "one query class: archetype matching, caching, occupancy watchers, counts and the first entity",
    "src/engine/core/entityQueryStream.ts": "one class iterating query rows and column spans with read/write plans",
    "src/engine/core/frameLoopSettings.ts": "frame loop settings resource plus timing resolution logic and its resolver class",
    "src/engine/core/frameRunner.ts": "one class running the fixed-tick frame loop with retiming, and sleeping while idle until woken",
    "src/engine/core/ownership.ts": "entity handle allocation plus about 10 small owner, row, name accessors over shared tables",
    "src/engine/core/rootSystemGroup.ts": "one class splitting root updates into simulation and presentation phases",
    "src/engine/core/runningList.ts": "one class keeping the ordered running list safe to mutate mid-walk",
    "src/engine/core/runningListTestFixtures.ts": "test support for the running list suites: probe systems and groups, components and a logged world",
    "src/engine/core/system.ts": "System base class: lifecycle, owned queries, update requirements and enabled state",
    "src/engine/core/systemGroup.ts": "SystemGroup base class: child membership, ordering and running list upkeep",
    "src/engine/core/world.ts": "World class: system registry, frame loop control, sleeping and waking, stepping and frame phases",
    "src/engine/datatypes/aabb.ts": "AABB namespace with about 20 small Float32Array box operations",
    "src/engine/datatypes/spatial/objectOctree.ts": "one octree class: batch insert, remove, query, subdivide and root growth",
    "src/engine/debugging/table.ts": "console.table style formatter: overloads, row conversion, cell formatting and layout",
    "src/engine/input/gamepads.ts": "one Gamepads resource: pad state, layouts, deadzones, rumble and button transitions",
    "src/engine/input/input.ts": "one Input resource: keys, pointer, focus, claims and compiled input map actions",
    "src/engine/input/inputEvent.ts": "input event types: about 15 event interfaces, their union, modifiers and gamepad limits",
    "src/engine/input/touchControlsSystem.ts": "touch controls system: the last sent layout snapshot with its comparison, plus the layout and remove records",
    "src/engine/math/quaternions.ts": "Quaternions namespace: multiply, normalize, axis-angle and Euler conversions",
    "src/engine/math/types/vec.ts": "branded Vec types plus about 35 generic Float32Array vector operations",
    "src/engine/math/types/vecArray.ts": "VecArray and its selector class: strided vector views over one Float32Array",
    "src/engine/network/clientGhost.ts": "one class holding a client ghost's wire state, carried components and interpolated/predicted mode switching",
    "src/engine/network/clientGhosts.ts": "one resource holding the client ghost registry, predicted-spawn adoption and the interpolation clock",
    "src/engine/network/clientInputCommands.ts": "one resource tracking sent input commands, server reports and tick lead, plus ~15 constants",
    "src/engine/network/clientPrediction.ts": "one class running rollback prediction: record, restore, resimulate and input swap share state",
    "src/engine/network/connectionInputCommands.ts": "one class buffering per-tick input commands for a connection and tracking input margin",
    "src/engine/network/ghostPrediction.ts": "one class holding the prediction history ring and saved live input of a ghost",
    "src/engine/network/ghostReceiveSystem.ts": "one system decoding snapshots into ghosts: spawn, full state, samples and error reporting",
    "src/engine/network/ghostSamples.ts": "one ring buffer of interpolation samples per ghost with bracket lookup",
    "src/engine/network/ghostSendSystem.ts": "one system gathering replicated components and placements into server ghosts each tick",
    "src/engine/network/index.ts": "barrel re-exporting the network module public API, exports not logic",
    "src/engine/network/inputCommandApplySystem.ts": "one system applying staged client input to owned action-input and component rows",
    "src/engine/network/inputCommandCodec.ts": "input command writer and reader pair sharing one wire format",
    "src/engine/network/inputCommandLayout.ts": "input command layout class, its cache and schema validation helpers",
    "src/engine/network/inputCommandSendSystem.ts": "one system collecting owned inputs and writing the client input command message",
    "src/engine/network/lagCompensation.ts": "one lookup function with its shared view-tick rule, server history branch and client sample branch",
    "src/engine/network/networkBytes.ts": "varint byte writer and reader pair plus zigzag helpers sharing one wire format",
    "src/engine/network/networkClient.ts": "one resource running the client connection state machine: connect, handshake, receive, close",
    "src/engine/network/networkLink.ts": "one class framing a transport connection: timestamps, round trip, timeout and close state",
    "src/engine/network/networkMessageCodec.ts": "one codec class switching all six message kinds over the shared kind byte, plus its range checks",
    "src/engine/network/networkPayload.ts": "message payload writer and reader pair sharing one wire format",
    "src/engine/network/networkServer.ts": "one resource running the server: listen, handshake, join and per-connection input receive",
    "src/engine/network/networkSystems.ts": "server and client systems plus the system list, mostly imports and wiring",
    "src/engine/network/predictionCorrectionSystems.ts": "two small paired systems that apply and undo the prediction correction offset",
    "src/engine/network/replicatedFieldCodec.ts": "per-encoding field wire kernel and the component and slot-delta encode/decode built on it",
    "src/engine/network/replicatedFieldLayout.ts": "field encodings and blends plus validating and converting one field schema to its field layout",
    "src/engine/network/replicationLayout.ts": "replication layout class, its cache and the schema-to-component and canonical-text helpers it builds from",
    "src/engine/network/serverGhost.ts": "one class holding a server ghost's gathered wire state, relevance, placement and spawn key",
    "src/engine/network/serverGhosts.ts": "one resource registering server ghosts and building budgeted per-connection snapshots",
    "src/engine/network/snapshotCandidates.ts": "one candidate list class with section fill, priority sort and byte-budget selection",
    "src/engine/network/snapshotCodec.ts": "snapshot writer and reader pair with stage checks sharing one section-ordered wire format",
    "src/engine/network/webSocketClientTransport.ts": "WebSocket client transport: the structural WebSocket types, one connection class and the transport that opens it",
    "src/engine/physics/bodyMembershipSystem.ts": "one system validating body hierarchy rules and resolving collider owners",
    "src/engine/physics/bvh/bvhNodes.ts": "one SoA node store for the BVH: alloc, refit, bounds and area queries",
    "src/engine/physics/bvh/clusteredBvh.ts": "one BVH class: rebuild, insert, remove, refit and pair/AABB queries",
    "src/engine/physics/bvh/segmentTraversal.ts": "one segment traversal kernel over the BVH: closest-item and all-items walks sharing a near-first stack",
    "src/engine/physics/contactEvents.ts": "one class diffing physics contacts into enter and exit events for a subject query",
    "src/engine/physics/contactSolverSystem.ts": "one system with span callbacks that copy bodies into the solver and velocities back",
    "src/engine/physics/contacts/boxContacts.ts": "box-box SAT narrowphase: axis search, face clipping and edge contacts share scratch state",
    "src/engine/physics/contacts/capsuleContacts.ts": "capsule narrowphase against spheres, capsules and boxes: all three write one shared scratch normal",
    "src/engine/physics/contacts/contactCandidates.ts": "one class merging contact points and reducing them to a four-point manifold",
    "src/engine/physics/contacts/sphereContacts.ts": "sphere-sphere and sphere-box narrowphase with their exit-normal helpers",
    "src/engine/physics/ownerPartTrees.ts": "one collection of per-owner part trees: update, rebuild policy and tree-accelerated overlap queries",
    "src/engine/physics/ownerSlots.ts": "one slot table mapping owner entities to slots with bounds and change tracking",
    "src/engine/physics/ownerSnapshot.ts": "one class gathering collider shapes per owner and answering broadphase overlap queries",
    "src/engine/physics/physicsCasts.ts": "one class with raycast, sphereCast and their All variants plus hit records and stale checks",
    "src/engine/physics/physicsWorld.ts": "one resource facade over the owner snapshot: gather, broadphase and overlap queries",
    "src/engine/physics/positionIntegrationSystem.ts": "one system integrating velocity and angular velocity via span callbacks",
    "src/engine/physics/shapeRecords.ts": "one SoA store of sphere, AABB and box shapes with setters from matrices",
    "src/engine/physics/shapes/rayCasts.ts": "ray and sphere-cast distance kernels for spheres, AABBs and boxes built on one slab test and rounded-box sweep",
    "src/engine/physics/shapes/rayContacts.ts": "ray and sphere-cast hit point and normal writers for spheres, AABBs and boxes sharing entry-normal helpers",
    "src/engine/physics/solver/bodyInertia.ts": "one kernel accumulating compound-body inertia in shared scratch and writing its planar or spatial inverse",
    "src/engine/physics/solver/bodySleep.ts": "one class running island sleep and wake tracking across ticks",
    "src/engine/physics/solver/contactImpulses.ts": "warm start, normal plus friction solve and impulse store: three long unrolled kernels",
    "src/engine/physics/solver/contactPrepare.ts": "one unrolled contact prepare kernel plus tangent setup, mostly long arithmetic",
    "src/engine/physics/solver/contactSolver.ts": "one class orchestrating contact finding, waking and solving per tick",
    "src/engine/physics/solver/coupledNormals.ts": "one class relaxing coupled normal impulses with unrolled two- and four-point cases",
    "src/engine/physics/solver/sleepRecords.ts": "one store of per-slot sleep island records and partner lists",
    "src/engine/physics/solver/solverBodies.ts": "one SoA body table with ~30 small flag and state accessors",
    "src/engine/physics/solver/solverContacts.ts": "one contact store keyed by body pair with warm-start impulse matching",
    "src/engine/platform/platform.ts": "platform interface types plus feature detection, mostly type declarations",
    "src/engine/platform/timerFrameScheduler.ts": "timer-based frame scheduler: interval, uncapped and task-yield variants",
    "src/engine/project/projectManifest.ts": "manifest types and validation: ~12 per-field problem checkers plus the validator",
    "src/engine/rendering/2d/spriteImage.ts": "one sprite image class plus pattern-to-pixel conversion helpers",
    "src/engine/rendering/2d/spritePatternFile.ts": "sprite pattern file schema, JSON encode and decode, migration and parse",
    "src/engine/rendering/3d/lighting/sceneLights.ts": "one SoA light store with an add method per light kind and growth",
    "src/engine/rendering/3d/lighting/sceneLightsGatherSystem.ts": "one system with eight near-identical query blocks, one per light kind",
    "src/engine/rendering/3d/lighting/shapedLights.ts": "one class shading spot, capsule and rect lights per vertex, plus its view-space light setup",
    "src/engine/rendering/3d/lighting/vertexLighting.ts": "one class doing per-vertex lighting: per-frame light setup plus a hot shade loop over all light kinds",
    "src/engine/rendering/3d/mesh.ts": "one Mesh class: packed vertex data views, bounds, LOD attachment and cached OBJ file loading",
    "src/engine/rendering/3d/meshLod.ts": "LOD generation: vertex clustering with UV-seam handling and a resolution search per level",
    "src/engine/rendering/3d/objParser.ts": "one OBJ parser class: line dispatch, face triangulation and corner dedup into a MeshBuilder",
    "src/engine/rendering/3d/software/meshRasterizer.ts": "one class for the CPU mesh pipeline: clipping, vertex shading, triangle batching and worker dispatch",
    "src/engine/rendering/3d/software/meshSceneDrawer.ts": "one class that walks mesh queries per frame, draws each mesh and tracks draw stats",
    "src/engine/rendering/3d/software/rasterKernel.ts": "one self-contained hot rasterizer function, stringified into workers so it cannot import helpers",
    "src/engine/rendering/3d/software/rasterWorkerPool.ts": "worker pool: inline worker source template plus band scheduling, shared buffers and sync fallback",
    "src/engine/rendering/3d/software/textureStore.ts": "one class packing texture mip levels into a growable shared texel buffer and lookup table",
    "src/engine/rendering/text/asciiPixelFont.ts": "8x8 bitmap glyph table for the ASCII range, data not logic, plus a few generated block glyphs",
    "src/engine/rendering/textSprite.ts": "one TextSprite component: styled rows rebuilt from its image, colours and transparent char",
    "src/engine/saveData/saveData.ts": "one SaveData resource: open with a timeout, load with defaults and one warning per unreadable key, ordered writes that fall back to memory",
    "src/engine/scene/componentSchemaBuilder.ts": "fluent schema builder: key-type helpers plus one method per field kind across three builder classes",
    "src/engine/scene/componentSchemaRegistry.ts": "one registry class: register and lookup APIs per entry kind, field type resolution and instance checks",
    "src/engine/scene/dataAssets.ts": "data asset loading, reload, schema-change tracking and serialization in one service class with helpers",
    "src/engine/scene/engineComponentSchemas.ts": "list of every engine schema entry with its imports, registration table not logic",
    "src/engine/scene/fieldSchema.ts": "core field schema type definitions, about 30 types, plus asset type name constants and small field helpers",
    "src/engine/scene/fieldValueCodec.ts": "JSON encode and decode for every field kind: number, vector, color, entity, asset, struct, list",
    "src/engine/scene/index.ts": "barrel re-exporting the scene module public API, export lists only",
    "src/engine/scene/prefabCompiler.ts": "one class compiling a prefab document into a spawn template: root check and per-entity component plans",
    "src/engine/scene/prefabSpawnPlan.ts": "compiled prefab field plans: about 15 small value-source and field-write classes plus the compiler",
    "src/engine/scene/sceneAssetReferences.ts": "one collector walking asset, list and struct fields for asset references, merging load and preload choices",
    "src/engine/scene/sceneDeserialization.ts": "scene load and instantiate: two-pass entity creation, then root placement or parenting",
    "src/engine/scene/sceneDocument.ts": "scene document JSON types, parser, text writer and a chain of versioned format migrations",
    "src/engine/scene/sceneInPlaceApply.ts": "in-place scene apply: per-entity change planning, then removals, additions, field writes and references",
    "src/engine/scene/sceneLoadPlan.ts": "scene load planning shared by load and in-place apply: schema checks, value decoding and instantiation",
    "src/engine/scene/sceneManager.ts": "one SceneManager class: async load, cancel, activate, unload and scene membership queries",
    "src/engine/scene/sceneSerialization.ts": "scene saving: whole-world and entity-subtree serialization with row encoding and sibling-index helpers",
    "src/engine/scene/schemaEntries.ts": "schema entry union of about 10 kinds plus one registration function dispatching on each",
    "src/engine/testing/harness.ts": "test harness shim: bun passthrough plus a minimal node implementation of describe, expect and hooks",
    "src/engine/testing/lagCompensationRig.ts": "test rig for lag compensation: target path, target mover and lookup log systems and the rig itself",
    "src/engine/testing/memoryNetwork.ts": "simulated in-memory network: event queue, cable, connection ends, listener and latency or loss conditions",
    "src/engine/testing/memoryPlatform.ts": "in-memory platform fake: terminal, file source and clock classes behind one platform object",
    "src/engine/testing/predictedSpawnRig.ts": "test rig for predicted spawns: bullet components, fire system and server-client rig",
    "src/engine/testing/predictionRig.ts": "test rig for client prediction: ship components, about 6 small test systems and the rig itself",
    "src/engine/testing/snapshotProbe.ts": "snapshot test probe: one class decoding received ghost state plus helpers to run probes against a server",
    "src/engine/testing/webAudioFakes.ts": "fake Web Audio API: param, node, gain, panner, source and context classes plus audio batch helpers",
    "src/engine/translation/hierarchySyncSystem.ts": "one system reconciling Parent and Children components, with pending-write and detach handling",
    "src/engine/translation/interpolatedTransform.ts": "one component storing tick-stamped transform snapshots and blending between them",
    "src/engine/translation/localToWorld.ts": "matrix component with TRS accessors plus all its 4x4 matrix math: compose, multiply, invert, decompose",
    "src/engine/ui/boxPaint/uiBoxPaintPainter.ts": "one painter rasterizing a box's fill and hairline edges with rounded corners, keeping a content version that changes only when its paint changes",
    "src/engine/ui/dock/dockGeometry.ts": "dock geometry: rect types, split length distribution, placement and drop-zone hit testing",
    "src/engine/ui/dock/dockLayout.ts": "dock layout tree: types, about 40 query and immutable edit functions, normalize, parse and serialize",
    "src/engine/ui/index.ts": "barrel re-exporting the whole UI module public API, about 270 export lines",
    "src/engine/ui/layout/flexLayout.ts": "one flex layout engine class: measure, wrap, shrink, scroll reserve and place, sharing flat buffers",
    "src/engine/ui/layout/flexScrollCaps.ts": "one caps implementation for scroll containers with auto scrollbars, used by the flex layout",
    "src/engine/ui/schemas.ts": "schema entries for every UI component, about 40 declarations, data not logic",
    "src/engine/ui/text/textEditing.ts": "one text editing model: caret, selection, word moves and undo or redo history",
    "src/engine/ui/tree/hierarchyDrop.ts": "tree drag-and-drop: sibling list types, drop zone hit test and move or restore planning",
    "src/engine/ui/tree/treeRows.ts": "tree node and row types plus build and flatten functions with collapse and row limits",
    "src/engine/ui/fields/uiColorFieldSystem.ts": "one system for color fields: picker open, drag on gradient and hue, hex submit and restyling",
    "src/engine/ui/fields/uiColorPickerDrawer.ts": "one drawer class emitting color picker gradient and hue strip images into the draw list",
    "src/engine/ui/fields/uiColorPickerImages.ts": "color picker image generation: gradient and hue strip fills, markers and two image classes",
    "src/engine/ui/fields/uiColorPickerPopup.ts": "color picker popup: entity construction for each part, look application, open, restyle and close",
    "src/engine/ui/fields/uiColorValue.ts": "color math helpers: HSV to RGB and back, luma and hex text parse or format",
    "src/engine/ui/dock/uiDockBuildSystem.ts": "one system that gathers dock roots and drives the dock builder each frame",
    "src/engine/ui/dock/uiDockBuilder.ts": "one class turning a dock layout into UI entities: stage, create, apply splits and stacks, tabs",
    "src/engine/ui/dock/uiDockSystem.ts": "one system handling dock interaction: tab close, maximize, tab drag and drop to rearrange",
    "src/engine/ui/input/uiDragDropSystem.ts": "one system for generic drag and drop: press tracking, drop zone location and edge auto-scroll",
    "src/engine/ui/node/uiDrawList.ts": "draw list command buffer: column offset constants plus one class of typed growable arrays",
    "src/engine/ui/node/uiDrawListSystem.ts": "one system that gathers laid-out UI nodes and emits fills, borders, text and images",
    "src/engine/ui/input/uiDropIndicatorDrawer.ts": "one drawer class emitting the drag-and-drop insertion indicator line",
    "src/engine/ui/dropdown/uiDropdownKeys.ts": "keyboard handling for dropdowns: open, close, highlight move, paging and type-ahead",
    "src/engine/ui/dropdown/uiDropdownPopup.ts": "dropdown popup functions: style, open, close, choose and highlight options",
    "src/engine/ui/dropdown/uiDropdownSystem.ts": "one system for dropdown pointer interaction, dismissal and open-list settling",
    "src/engine/ui/input/uiEvents.ts": "about 25 UI event type declarations plus the per-frame event queue class",
    "src/engine/ui/input/uiFocusSystem.ts": "one focus system: pointer focus, tab traversal across scopes, focus bits and reveal",
    "src/engine/ui/input/uiKeyboardSystem.ts": "one system routing key presses along the focus path, to fields and global shortcuts",
    "src/engine/ui/node/uiLayoutSystem.ts": "one system bridging ECS to flex layout: gather nodes, build tree, copy styles, write rects back",
    "src/engine/ui/list/uiListSelecting.ts": "list selection logic: click, range and modifier selection, cursor moves and scroll-to-row",
    "src/engine/ui/list/uiListSystem.ts": "one virtualized list system: row pooling, spacers, placement and row pointer events",
    "src/engine/ui/menu/uiMenuBarMenus.ts": "menu bar helpers: open, close and switch menus and move focus between titles",
    "src/engine/ui/menu/uiMenuBarSystem.ts": "one system for menu bars: title sync, click and hover open, Alt-tap focus",
    "src/engine/ui/menu/uiMenuKeys.ts": "keyboard navigation for menus and menu bars: arrows, submenus and mnemonics",
    "src/engine/ui/menu/uiMenuPopup.ts": "menu popup functions: theme lookups, row entity construction, open, close, submenu and focus chain",
    "src/engine/ui/menu/uiMenuRowDrawer.ts": "one drawer class emitting menu row text, shortcut labels and separators",
    "src/engine/ui/menu/uiMenuSystem.ts": "one system for menu pointer interaction: click, hover highlight and delayed submenu open",
    "src/engine/ui/popup/uiModalLookSystem.ts": "one system applying backdrop, dialog box and layout looks to modal dialogs",
    "src/engine/ui/popup/uiModalSystem.ts": "two systems in one file: modal open bookkeeping plus backdrop close and focus trapping",
    "src/engine/ui/fields/uiNumberFieldSystem.ts": "one system: number field submit plus drag-to-scrub, each a few small private steps",
    "src/engine/ui/input/uiPointerNodes.ts": "pointer flag constants, flag derivation from components, and the SoA hit-test node table",
    "src/engine/ui/input/uiPointerSystem.ts": "one system owning the whole pointer pipeline: hover paths, press, drag, click, wheel, capture",
    "src/engine/ui/popup/uiPopupChain.ts": "popup chain queries (root, depth, descendants, close) plus the hook and system that use them",
    "src/engine/ui/popup/uiPopupSidePlacementSystem.ts": "one system placing side popups beside their anchor; lifecycle boilerplate plus 4 helpers",
    "src/engine/ui/node/uiRootOrder.ts": "UI root ordering: comparators, sibling paths and a class ranking roots under enabled ancestors",
    "src/engine/ui/node/uiScrollSystem.ts": "one system for scroll containers: wheel, scrollbar press and drag plus three small helpers",
    "src/engine/ui/controls/uiSliderDrawer.ts": "slider content drawer: gather, change tracking and glyph-run emit in one class",
    "src/engine/ui/controls/uiSliderSystem.ts": "one system for slider input: press, drag, column mapping and drag-interest sync",
    "src/engine/ui/dock/uiSplitLayoutSystem.ts": "one system for split layout: iterative fit passes, child sizing and handle placement",
    "src/engine/ui/dock/uiSplitSystem.ts": "one system for split handles: gap hit-testing, pointer shapes, focus marks and press/drag/release",
    "src/engine/ui/dock/uiSplitterDrawer.ts": "splitter content drawer: gather plus separate row and column line emitters",
    "src/engine/ui/dock/uiTabsDrawer.ts": "tabs strip drawer: gather titles, emit close glyphs and separators in one class",
    "src/engine/ui/dock/uiTabsParts.ts": "tabs strip and title part builders: styling, component lists, names and teardown",
    "src/engine/ui/dock/uiTabsSystem.ts": "one system for tabs: syncing parts, title and close-glyph clicks, revealing the active title",
    "src/engine/ui/textField/uiTextFieldEdit.ts": "text field edit session class: open, compose, flush, commit, cancel and caret column mapping",
    "src/engine/ui/textField/uiTextFieldHostSystem.ts": "system forwarding focused text field state to the host: caret rect, copy text, IME state",
    "src/engine/ui/textField/uiTextFieldKeys.ts": "text field key handling: editing chord and plain key mappings plus the handler class",
    "src/engine/ui/popup/uiTooltipSystem.ts": "one system for tooltips: hover and focus triggers, delay and grace timing, show and hide",
    "src/engine/ui/node/uiTreeIndex.ts": "flattened UI tree index resource: parallel typed arrays with many small accessors",
    "src/engine/ui/list/uiTreeRenameSystem.ts": "one system for in-place tree row rename: begin on double click, keep open, place, finish",
    "src/engine/ui/list/uiTreeRowSystem.ts": "one system syncing tree row labels and state onto list rows; mostly query declarations",
    "src/engine/ui/list/uiTreeViewKeys.ts": "tree view key handler: sibling move destination helpers plus expand, collapse and move keys",
    "src/engine/ui/list/uiTreeViewSystem.ts": "one tree view system: row flattening and search, reveal, hover-expand on drag, disclosure presses",
    "src/engine/ui/fields/uiVectorFieldParts.ts": "vector field part builders: label, value and unit styling, names and component lists",
    "src/engine/ui/fields/uiVectorFieldSyncSystem.ts": "one system rebuilding and restyling vector field parts when the field changes",
    "src/engine/ui/fields/uiVectorFieldSystem.ts": "one system for vector field input: per-axis scrub and value write-back",
    "src/hosts/server/bunWebSocketServerTransport.ts": "Bun WebSocket server transport: one transport class with the private connection and listener classes it creates",
    "src/hosts/terminal/ansi/ansiCellEncoder.ts": "ANSI cell encoder class: one hot row-encoding loop over cell kinds plus background style caching",
    "src/hosts/terminal/ansi/ansiTextRows.ts": "ANSI text to cell rows parser: SGR code constants and state machine plus row and sprite output",
    "src/hosts/terminal/fileLogger.ts": "Console implementation writing to log files: every Console method plus nested group rendering",
    "src/hosts/terminalInput/ansiKeyDecoder.ts": "legacy ANSI key decoder class: one generator state machine over escape sequences plus code naming",
    "src/hosts/terminalInput/kittyKeyboardProtocol.ts": "kitty keyboard protocol: push/query flags, report patterns, modifier and event decoding, report parsers",
    "src/hosts/terminalInput/terminalInput.ts": "terminal input class: mode setup, key protocols, paste, focus, mouse and cell-size reports",
    "src/hosts/terminalInput/win32BracketedPaste.ts": "reassembles bracketed paste from win32 input mode key records; byte constants plus one class",
    "src/hosts/web/bitmapCanvasDisplay.ts": "bitmaprenderer canvas display class plus its query-string factory",
    "src/hosts/web/canvasDisplayShell.ts": "canvas display shell class: mount, visibility, focus, cursor, DPR tracking, status and frame present",
    "src/hosts/web/canvasGlyphSource.ts": "canvas glyph rasterizer: the canvas interfaces it draws through, font fitting and the glyph source class",
    "src/hosts/web/domInput.ts": "DOM input listener class: keyboard, pointer, wheel, focus, clipboard and composition handlers",
    "src/hosts/web/domUiHost.ts": "DOM UI host: hidden textarea for IME and clipboard positioned from the caret rect",
    "src/hosts/web/gamepadInput.ts": "gamepad poller: its target and option types plus a class diffing buttons and axes each poll",
    "src/hosts/web/gpuCanvasDisplay.ts": "WebGPU canvas display class plus its query-string factories",
    "src/hosts/web/indexedDbSaveDataStore.ts": "IndexedDB save data store class plus the structural IndexedDB interfaces it uses and its request helpers",
    "src/hosts/web/indexedDbTestFixtures.ts": "test support: an in-memory IndexedDB fake (factory, database, transactions, requests) with injectable failures",
    "src/hosts/web/messagePortClientTransport.ts": "MessagePort client side: one transport class and the connection class it drives over delayed delivery",
    "src/hosts/web/messagePortServerTransport.ts": "MessagePort server side: transport, listener, per-port endpoint and connection classes that only work together",
    "src/hosts/web/pixelCanvasDisplay.ts": "pixel canvas display class plus its query-string factories",
    "src/hosts/web/preloadedFileSource.ts": "preloading file source class: eager, lazy and on-demand loads with progress over fetched files",
    "src/hosts/web/touchControlsDom.ts": "structural DOM types the touch overlay needs: events, elements, container, window, orientation sensor and page",
    "src/hosts/web/touchControlsOverlay.ts": "touch overlay class: visibility, DOM build, per-pointer stick and button tracking and focus restore",
    "src/hosts/web/touchControlsStyle.ts": "touch overlay class names and its injected style sheet, every size a named constant",
    "src/hosts/web/touchTilt.ts": "tilt math: angle wrapping, screen quarter turns, screen-relative mapping, deadzone and scale, plus the calibration class",
    "src/hosts/web/touchTiltToggle.ts": "TILT toggle class: tap handling, permission request and answer, orientation listener and calibration",
    "src/hosts/web/webAudioPlayer.ts": "Web Audio player class: command dispatch, clip decoding, voices and bus gain",
    "src/hosts/web/worldPage.ts": "the world page: starting the worker page on a click or by itself and leaving it, answering desktop window close requests and guarding unsaved changes",
    "src/hosts/web/worldWorkerPage.ts": "page side of the world worker: worker and UI host interfaces plus the connect function",
    "src/hosts/web/worldWorkerPlatform.ts": "worker side page connection: presenters, surfaces, UI host, input and messaging in one class",
    "src/hosts/web/worldWorkerProtocol.ts": "page and worker message types with their runtime guards",
    "src/toolchain/blueprints/blueprintAccess.ts": "one field access class: own-row, resource and cross-entity reads, write targets, lookup and resource members and their fallbacks",
    "src/toolchain/blueprints/blueprintBody.ts": "the shared body emitter base: node contexts, execution chains, nested scopes, inputs with their trace guards, statement outputs and literals",
    "src/toolchain/blueprints/blueprintCatalog.ts": "types plus the schema field mapping: catalog types, fields, project functions and systems",
    "src/toolchain/blueprints/blueprintEngineNames.ts": "the engine names generated blueprint code imports, one constant per engine class, function or type, with each engine module path they come from",
    "src/toolchain/blueprints/blueprintFunctionBody.ts": "one graph function emitter class: entity-addressed field access, returns, the signature and the default return",
    "src/toolchain/blueprints/blueprintGraph.ts": "one blueprint graph resolver class: node setup, value and link checks, required inputs and cycles",
    "src/toolchain/blueprints/blueprintPalette.ts": "the node palette: the candidates of each setting kind, each entry's resolved pins, its browse path (category, kind, owner, member) and the order by path",
    "src/toolchain/blueprints/blueprintModule.ts": "one blueprint module class: claimed names, imports, constants, functions, value type text and the component and tag classes",
    "src/toolchain/blueprints/blueprintNodeDefinition.ts": "types only: node definitions, their setup, settings and emit contexts, and event triggers",
    "src/toolchain/blueprints/blueprintSetup.ts": "one node settings resolver class: field, variable, action, count, scene, function, event and entity filter settings, each problem naming its value",
    "src/toolchain/blueprints/blueprintSystem.ts": "one blueprint system emitter class: event passes and their loops, row field access, system members, frame values, row types and the System class lines",
    "src/toolchain/blueprints/compileBlueprint.ts": "graph-level checks class for names, requires, variables and order settings, plus the module layout and the compile entry",
    "src/toolchain/blueprints/nodes/structure.ts": "the structural nodes that write through the command buffer: spawn prefab, destroy, add and remove component, enable, disable and set parent",
    "src/toolchain/blueprints/projectBlueprintCatalog.ts": "the project's blueprint catalog: schema types, systems, each graph's component, tag, system and custom events, input actions, functions, asset paths, scene paths and the components on each prefab's root",
    "src/toolchain/build/editorBuild.ts": "editor worker build: generation, worker and extension bundling and the build report",
    "src/toolchain/build/featureDetection.ts": "one TS AST platform feature detector class: guards, symbol feature lookup and use tracking",
    "src/toolchain/build/projectAssets.ts": "one recorder walking documents, prefabs and meshes into the asset manifest",
    "src/toolchain/build/webBuild.ts": "web site build class: entry points, bundles, pages, data files, gzip parts and size limits",
    "src/toolchain/commands/build.ts": "build command: option parsing, feature-check runs, editor build and the bundle report output",
    "src/toolchain/commands/edit.ts": "edit command: option scopes, editor page choice per target, sharing settings and connecting to a shared project",
    "src/toolchain/commands/world.ts": "world command: argument ranges and scopes, then one small handler per operation and its text and JSON output",
    "src/toolchain/generate/engineCatalog.ts": "mostly data: engine module lists, system and code export rules, plus catalog builders",
    "src/toolchain/generate/generatedFiles.ts": "generated file state checks, write and describe; small helpers over the generator list",
    "src/toolchain/generate/incrementalProgram.ts": "incremental TS program host: source file cache, file system probe tables and the program class",
    "src/toolchain/generate/inputActions.ts": "input actions generator: read action names from JSON and emit the name table module",
    "src/toolchain/generate/mains.ts": "generated main entry writer: one method per target (terminal, server, web page, worker, editor)",
    "src/toolchain/generate/projectSources.ts": "project source discovery helpers plus the ProjectSources class with symbol and class queries",
    "src/toolchain/generate/reachability.ts": "feature reachability analysis: JSON type name scans plus a closure over data, code and assets",
    "src/toolchain/generate/schemas.ts": "schema generator: one class mapping TS types to field schemas plus the schema module renderer",
    "src/toolchain/generate/systems.ts": "systems generator: discover System subclasses, pass lists and render the systems module",
    "src/toolchain/liveWorld/liveWorldHost.ts": "one background world host class: project build, editor worker, event tracking, the HTTP call handler and shutdown",
    "src/toolchain/liveWorld/liveWorldInspection.ts": "live world text and JSON: entity forest and tree lines, entity lookup, component fields and mode text",
    "src/toolchain/liveWorld/liveWorldLaunch.ts": "live world start and stop: claim, detached host spawn, waiting for its record or its exit, and the stop wait",
    "src/toolchain/liveWorld/liveWorldState.ts": "live world state files: record types and parsing, per-project paths, atomic claim and replace, process probe",
    "src/toolchain/package/windowPackage.ts": "window packaging script: product info, app staging, executable hardening and zip release",
    "src/toolchain/package/zipArchive.ts": "one zip writer class with its private DOS date conversion and little-endian record builder",
    "src/toolchain/projectMigration.ts": "project file migration: table of versioned file kinds plus parse, migrate and write",
    "src/toolchain/serve/devServer.ts": "dev server: site build, project server, page events, loopback binding and the optional project share",
};
const DECLARATION_STATEMENT_KINDS: ReadonlySet<TypeScript.SyntaxKind> = new Set([
    ts.SyntaxKind.ImportDeclaration,
    ts.SyntaxKind.ImportEqualsDeclaration,
    ts.SyntaxKind.ExportDeclaration,
    ts.SyntaxKind.FunctionDeclaration,
    ts.SyntaxKind.ClassDeclaration,
    ts.SyntaxKind.InterfaceDeclaration,
    ts.SyntaxKind.TypeAliasDeclaration,
    ts.SyntaxKind.EnumDeclaration,
    ts.SyntaxKind.ModuleDeclaration,
    ts.SyntaxKind.VariableStatement,
]);
const ENGINE_WORLD_SOURCE = "src/engine/core/world.ts";
const ENGINE_START_GAME_SOURCE = "src/engine/project/startGame.ts";
const SOURCE_PREFIX = "src/";
const PACKAGE_MANIFEST_FILE = "package.json";
const PACKAGE_SCOPE = "@jsengine/";
const PACKAGE_ROOT_EXPORT = ".";
const BARREL_FILE = "index.ts";

interface PackageManifest {
    readonly name: string;
    readonly workspaces?: readonly string[];
    readonly exports?: Readonly<Record<string, string>>;
}

interface DemoImport {
    readonly importer: string;
    readonly specifier: string;
    readonly target: string | undefined;
}

function readPackageManifest(folder: string): PackageManifest {
    return JSON.parse(fs.readFileSync(path.join(folder, PACKAGE_MANIFEST_FILE), "utf8")) as PackageManifest;
}

function exportedBarrels(): ReadonlyMap<string, string> {
    return new Map((readPackageManifest(ROOT).workspaces ?? []).flatMap(workspace => {
        const folder = path.join(ROOT, workspace);
        const {name, exports} = readPackageManifest(folder);
        return Object.entries(exports ?? {}).map(([subpath, target]): [string, string] => [name + subpath.slice(PACKAGE_ROOT_EXPORT.length), path.join(folder, target)]);
    }));
}

const EXPORTED_BARRELS = exportedBarrels();

function memoized<Result>(compute: (key: string) => Result): (key: string) => Result {
    const results = new Map<string, Result>();
    return key => {
        if (!results.has(key)) results.set(key, compute(key));
        return results.get(key)!;
    };
}

const sourceText = memoized(file => fs.readFileSync(file, "utf8"));
const isFile = memoized(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
const typeScriptFilesUnder: (directory: string) => string[] = memoized(directory =>
    fs.readdirSync(directory, {withFileTypes: true}).flatMap(entry => {
        const full = path.join(directory, entry.name);
        if (entry.isDirectory()) return BUILD_OUTPUT_DIRECTORIES.has(entry.name) ? [] : typeScriptFilesUnder(full);
        return entry.name.endsWith(TYPESCRIPT_EXTENSION) ? [full] : [];
    }));

function fromRoot(file: string): string {
    return path.relative(ROOT, file).replace(/\\/g, "/");
}

function linesMatching(files: readonly string[], pattern: RegExp): string[] {
    return files.flatMap(file => sourceText(file).split(/\r?\n/).flatMap((line, index) =>
        pattern.test(line) ? [`${fromRoot(file)}:${index + 1}: ${line.trim()}`] : []));
}

function editorAppLayerOf(folder: string | undefined, file: string | undefined): string {
    if (folder !== GENERATED_FOLDER || file === undefined || file === GENERATED_INPUT_ACTIONS_FILE) return EDITOR_APP;
    const generatedBackend = GENERATED_BACKEND_FILE.exec(file)?.[1];
    return generatedBackend === undefined ? EDITOR_APP_GENERATED : `${EDITOR_APP} backend ${generatedBackend}`;
}

function layerOf(file: string): string | undefined {
    const [top, second, third, fourth, fifth] = fromRoot(file).split("/");
    if (top === "src" && (second === "hosts" || second === "backends")) return `${second}/${third}`;
    if (top === "src" && second === "editor" && third === EDITOR_LAUNCH_FOLDER) return "editor launch";
    if (top === "src" && second === "editor" && third === EDITOR_PROJECT_FOLDER) return "editor project";
    if (top === "src" && second === "editor" && third === EDITOR_DESKTOP_FOLDER) return "editor desktop";
    if (top === "src" && second === "editor" && third === EDITOR_MODEL_FOLDER) return EDITOR_MODEL;
    if (top === "src" && second === "editor" && third === EDITOR_APP_FOLDER) return editorAppLayerOf(fourth, fifth);
    if (top === "src" && second === "editor" && fourth === undefined && EDITOR_PROTOCOL_FILES.includes(third)) return EDITOR_PROTOCOL;
    if (top === "src") return second;
    if (top === "demo" && third === DEMO_BACKEND_FOLDER) return `demo backend ${fourth}`;
    const generatedBackend = top === "demo" && third === DEMO_GENERATED_FOLDER ? GENERATED_BACKEND_FILE.exec(fourth)?.[1] : undefined;
    if (generatedBackend !== undefined) return `demo backend ${generatedBackend}`;
    const isGameGeneratedFile = fourth === GENERATED_INPUT_ACTIONS_FILE || fourth === GENERATED_CONFIG_FILE;
    if (top === "demo" && third === DEMO_GENERATED_FOLDER && isGameGeneratedFile) return "demo";
    if (top === "demo" && third === DEMO_GENERATED_FOLDER && fourth !== undefined) return "demo generated";
    if (top === "demo") return third === DEMO_LAUNCH_ENTRY ? "demo launch" : "demo";
    return undefined;
}

function resolvedImport(importer: string, specifier: string): string | undefined {
    if (specifier.startsWith(PACKAGE_SCOPE)) return EXPORTED_BARRELS.get(specifier);
    const base = path.resolve(path.dirname(importer), specifier);
    return RESOLVE_SUFFIXES.map(suffix => base + suffix).find(isFile);
}

function layerOfTarget(file: string): string {
    return layerOf(file) ?? fromRoot(file);
}

let wrongDirectionImportsFound: readonly string[] | undefined;

function wrongDirectionImports(): readonly string[] {
    wrongDirectionImportsFound ??= findWrongDirectionImports();
    return wrongDirectionImportsFound;
}

function findWrongDirectionImports(): string[] {
    const importers = [...typeScriptFilesUnder(SRC), ...typeScriptFilesUnder(DEMO)];
    const found = importers.flatMap(importer => {
        const allowed = ALLOWED_LAYERS[layerOf(importer)!];
        return [...sourceText(importer).matchAll(SOURCE_IMPORT)].flatMap(match => {
            const target = resolvedImport(importer, match[1]);
            if (target === undefined || allowed.includes(layerOfTarget(target))) return [];
            return [`${fromRoot(importer)} -> ${fromRoot(target)}`];
        });
    });
    return [...new Set(found)];
}

function specifiersOf(file: string): string[] {
    return [...sourceText(file).matchAll(SOURCE_IMPORT)].map(match => match[1]);
}

function importsOf(file: string): string[] {
    return specifiersOf(file).flatMap(specifier => {
        const target = resolvedImport(file, specifier);
        return target === undefined ? [] : [target];
    });
}

function importClosure(entries: readonly string[]): string[] {
    const reached = [...entries];
    const seen = new Set(reached);
    for (let i = 0; i < reached.length; i++) {
        for (const target of importsOf(reached[i])) {
            if (seen.has(target)) continue;
            seen.add(target);
            reached.push(target);
        }
    }
    return reached;
}

function statementsOtherThanDeclarations(file: string, source: TypeScript.SourceFile, statements: readonly TypeScript.Statement[]): string[] {
    return statements.flatMap(statement => {
        const namespaceBody = ts.isModuleDeclaration(statement) ? statement.body : undefined;
        if (namespaceBody !== undefined && ts.isModuleBlock(namespaceBody)) return statementsOtherThanDeclarations(file, source, namespaceBody.statements);
        if (DECLARATION_STATEMENT_KINDS.has(statement.kind)) return [];
        const line = source.getLineAndCharacterOfPosition(statement.getStart(source)).line + 1;
        return [`${fromRoot(file)}:${line}: ${ts.SyntaxKind[statement.kind]}: ${statement.getText(source).split(LINE_BREAK)[0]}`];
    });
}

function topLevelStatementsOtherThanDeclarations(file: string): string[] {
    const source = ts.createSourceFile(file, sourceText(file), ts.ScriptTarget.Latest, true);
    return statementsOtherThanDeclarations(file, source, source.statements);
}

function generatedGameMains(demo: string): string[] {
    const folder = path.join(DEMO, demo, DEMO_GENERATED_FOLDER);
    if (!fs.existsSync(folder)) return [];
    return fs.readdirSync(folder)
        .filter(name => name.startsWith(GENERATED_MAIN_PREFIX) && name.endsWith(TYPESCRIPT_EXTENSION) && !name.startsWith(GENERATED_EDITOR_MAIN_PREFIX))
        .map(name => path.join(folder, name));
}

function demoImports(): DemoImport[] {
    return typeScriptFilesUnder(DEMO).flatMap(importer => specifiersOf(importer).map(specifier => ({importer, specifier, target: resolvedImport(importer, specifier)})));
}

function isPackageImport(demoImport: DemoImport): boolean {
    return demoImport.specifier.startsWith(PACKAGE_SCOPE);
}

function describeDemoImport({importer, specifier}: DemoImport): string {
    return `${fromRoot(importer)} -> ${specifier}`;
}

function isSourceBarrel(file: string): boolean {
    return fs.existsSync(file) && path.basename(file) === BARREL_FILE && fromRoot(file).startsWith(SOURCE_PREFIX);
}

function gameEntries(): string[] {
    const demoNames = fs.readdirSync(DEMO, {withFileTypes: true}).filter(entry => entry.isDirectory()).map(entry => entry.name);
    const handWrittenEntries = demoNames.map(name => path.join(DEMO, name, DEMO_LAUNCH_ENTRY)).filter(file => fs.existsSync(file));
    return [...demoNames.flatMap(generatedGameMains), ...handWrittenEntries];
}

function editorAppRelativeImportsOutsideTheEditor(): string[] {
    return typeScriptFilesUnder(EDITOR_APP_ROOT).flatMap(importer => specifiersOf(importer).flatMap(specifier => {
        const target = specifier.startsWith(PACKAGE_SCOPE) ? undefined : resolvedImport(importer, specifier);
        return target === undefined || EDITOR_APP_RELATIVE_IMPORT_LAYERS.includes(layerOfTarget(target)) ? [] : [`${fromRoot(importer)} -> ${specifier}`];
    }));
}

function lineCount(file: string): number {
    return sourceText(file).replace(TRAILING_LINE_BREAK, "").split(LINE_BREAK).length;
}

function isLengthRuleSource(file: string): boolean {
    return !file.endsWith(TEST_SUFFIX) && !file.endsWith(WGSL_MODULE_SUFFIX) && !fromRoot(file).split("/").includes(GENERATED_FOLDER);
}

interface LongSourceFile {
    file: string;
    lines: number;
}

function longSourceFiles(): LongSourceFile[] {
    return LENGTH_RULE_ROOTS.flatMap(typeScriptFilesUnder).filter(isLengthRuleSource)
        .map(file => ({file: fromRoot(file), lines: lineCount(file)}))
        .filter(({lines}) => lines > MAX_SOURCE_LINES);
}

function staleLongFileReasonWarning(file: string): string {
    const absolute = path.join(ROOT, file);
    const state = fs.existsSync(absolute) ? `${lineCount(absolute)} lines, no longer over ${MAX_SOURCE_LINES}` : "no longer exists";
    return `long-file rule: ${file} has a LONG_FILE_REASONS entry but ${state}`;
}

describe("source rules", () => {
    test("only src/hosts/terminal, src/hosts/desktop, src/editor/desktop and src/toolchain touch node APIs among the non-test files under src/", () => {
        const sourceFiles = typeScriptFilesUnder(SRC).filter(file => !file.endsWith(TEST_SUFFIX));
        const isNodeHost = (file: string) => NODE_API_HOSTS.some(host => fromRoot(file).startsWith(host));
        expect(linesMatching(sourceFiles.filter(file => !isNodeHost(file)), NODE_API_USE)).toEqual([]);
        expect(linesMatching(sourceFiles.filter(isNodeHost), NODE_API_USE).length).toBeGreaterThan(0);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("suites import the test harness, never bun:test", () => {
        const suiteFiles = SUITE_ROOTS.flatMap(typeScriptFilesUnder).filter(file => file !== HARNESS);
        expect(linesMatching(suiteFiles, BUN_TEST_IMPORT)).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("imports point engine <- backends <- hosts, backends never import each other, demo game code imports only the engine", () => {
        const found = wrongDirectionImports();
        expect(found.filter(entry => !WRONG_DIRECTION_ALLOWLIST.includes(entry))).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("the cells and pixels backends are separate layers, gpu builds on pixels only, demo backend folders follow them, and every source folder has one", () => {
        expect(ALLOWED_LAYERS["backends/cells"].includes("backends/pixels")).toBe(false);
        expect(ALLOWED_LAYERS["backends/pixels"].includes("backends/cells")).toBe(false);
        expect(ALLOWED_LAYERS["backends/cells"].includes("backends/gpu")).toBe(false);
        expect(ALLOWED_LAYERS["backends/pixels"].includes("backends/gpu")).toBe(false);
        expect(ALLOWED_LAYERS["backends/gpu"].includes("backends/cells")).toBe(false);
        expect(ALLOWED_LAYERS["demo backend cells"].some(layer => layer === "backends/pixels" || layer === "backends/gpu")).toBe(false);
        expect(ALLOWED_LAYERS["demo backend pixels"].some(layer => layer === "backends/cells" || layer === "backends/gpu")).toBe(false);
        expect(ALLOWED_LAYERS["demo backend gpu"].includes("backends/cells")).toBe(false);
        expect(DEMO_BACKENDS.some(layer => ALLOWED_LAYERS["demo"].includes(layer))).toBe(false);
        const layers = new Set([...typeScriptFilesUnder(SRC), ...typeScriptFilesUnder(DEMO)].map(file => layerOf(file)!));
        expect([...layers].filter(layer => ALLOWED_LAYERS[layer] === undefined)).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("terminal input imports only the engine, so the terminal host and the editor's terminal simulation share it", () => {
        expect(ALLOWED_LAYERS[TERMINAL_INPUT]).toEqual(["engine", TERMINAL_INPUT]);
        expect(ALLOWED_LAYERS["hosts/terminal"].includes(TERMINAL_INPUT) && ALLOWED_LAYERS["editor launch"].includes(TERMINAL_INPUT)).toBe(true);
        expect(NODE_API_HOSTS.some(host => `src/${TERMINAL_INPUT}/`.startsWith(host))).toBe(false);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("src/editor/model imports only the engine, src/editor/project, the editor protocol and itself, so the page, desktop, launch, world, hosts and backends stay out of it", () => {
        expect(ALLOWED_LAYERS[EDITOR_MODEL]).toEqual(EDITOR_MODEL_IMPORTS);
        expect(typeScriptFilesUnder(SRC).some(file => layerOf(file) === EDITOR_MODEL)).toBe(true);
        expect(typeScriptFilesUnder(SRC).some(file => layerOf(file) === EDITOR_PROTOCOL)).toBe(true);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("src/editor/app imports only the engine, src/editor/model, src/editor/project, the editor protocol and itself, and its generated files import what a demo's generated files import", () => {
        expect(ALLOWED_LAYERS[EDITOR_APP]).toEqual(EDITOR_APP_IMPORTS);
        expect(typeScriptFilesUnder(SRC).some(file => layerOf(file) === EDITOR_APP)).toBe(true);
        const asEditorAppLayer = (layer: string) => layer.replace(DEMO_LAYER_PREFIX, EDITOR_APP);
        for (const demoLayer of [...DEMO_BACKENDS, DEMO_GENERATED]) {
            expect(ALLOWED_LAYERS[asEditorAppLayer(demoLayer)]).toEqual(ALLOWED_LAYERS[demoLayer].map(asEditorAppLayer));
        }
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("src/editor/app reaches the engine only through the packages a project imports, and the rest of src/ only in src/editor/model, src/editor/project and the editor protocol", () => {
        expect(editorAppRelativeImportsOutsideTheEditor()).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("no game entry reaches src/editor through its relative and package imports", () => {
        const entries = gameEntries();
        expect(entries.filter(file => !fs.existsSync(file)).map(fromRoot)).toEqual([]);
        expect(entries.some(file => fromRoot(file).endsWith(`/${DEMO_LAUNCH_ENTRY}`))).toBe(true);
        expect(entries.some(file => path.basename(file).startsWith(GENERATED_MAIN_PREFIX))).toBe(true);
        const reached = importClosure(entries).map(fromRoot);
        expect(reached.includes(ENGINE_WORLD_SOURCE)).toBe(true);
        expect(reached.includes(ENGINE_START_GAME_SOURCE)).toBe(true);
        expect(reached.filter(file => file.startsWith(EDITOR_SOURCES))).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("no game entry reaches src/engine/blueprints other than the runtime its generated systems call: the node helpers and, in editor builds, the trace", () => {
        const reached = importClosure(gameEntries()).map(fromRoot);
        expect(reached.includes(ENGINE_WORLD_SOURCE)).toBe(true);
        expect(reached.filter(file => file.startsWith(ENGINE_BLUEPRINT_SOURCES) && !BLUEPRINT_RUNTIME.test(file))).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("demo files, generated ones included, import src/ only through the engine packages' exports", () => {
        const imports = demoImports();
        const packageImports = imports.filter(isPackageImport);
        expect(packageImports.length).toBeGreaterThan(0);
        expect(packageImports.filter(({target}) => target === undefined).map(describeDemoImport)).toEqual([]);
        const relativeIntoSource = imports.filter(demoImport => !isPackageImport(demoImport) && demoImport.target !== undefined && fromRoot(demoImport.target).startsWith(SOURCE_PREFIX));
        expect(relativeIntoSource.map(describeDemoImport)).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("every exports target is an index.ts barrel under src/, so the layer rules see a package import as an import of that barrel", () => {
        expect(EXPORTED_BARRELS.size).toBeGreaterThan(0);
        expect([...EXPORTED_BARRELS].filter(([, barrel]) => !isSourceBarrel(barrel)).map(([specifier]) => specifier)).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("src/engine and src/backends run no code when imported: their top-level statements are declarations and exports only", () => {
        const sourceFiles = SIDE_EFFECT_FREE_ROOTS.flatMap(typeScriptFilesUnder).filter(file => !file.endsWith(TEST_SUFFIX));
        const found = sourceFiles.flatMap(topLevelStatementsOtherThanDeclarations);
        expect(found.filter(entry => !TOP_LEVEL_STATEMENT_ALLOWLIST.some(allowed => entry.startsWith(allowed)))).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("every allowlist entry is still a wrong-direction import, so the list only shrinks", () => {
        const found = new Set(wrongDirectionImports());
        expect(WRONG_DIRECTION_ALLOWLIST.filter(entry => !found.has(entry))).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("source files in src, demo, scripts or bench over 100 lines without a long-file reason, and stale reasons, are reported as warnings", () => {
        const found = longSourceFiles();
        for (const {file, lines} of found.filter(({file}) => LONG_FILE_REASONS[file] === undefined)) {
            console.warn(`long-file rule: ${file} has ${lines} lines, over ${MAX_SOURCE_LINES}, and no LONG_FILE_REASONS entry`);
        }
        const foundFiles = new Set(found.map(({file}) => file));
        for (const file of Object.keys(LONG_FILE_REASONS).filter(file => !foundFiles.has(file))) {
            console.warn(staleLongFileReasonWarning(file));
        }
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("every long-file reason is one non-empty line", () => {
        expect(Object.entries(LONG_FILE_REASONS).filter(([, reason]) => reason.trim() === "" || LINE_BREAK.test(reason)).map(([file]) => file)).toEqual([]);
    });
});
