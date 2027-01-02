import {describe, expect, test} from "../testing/harness";
import {PROJECT_MANIFEST_FILE, validateProjectManifest} from "./projectManifest";
import type {ProjectManifestValidation} from "./projectManifest";
import {projectFileExtension, projectRelativePath} from "./projectPaths";
import {DEFAULT_SPLASH_DURATION_MS} from "./projectSplash";

const BASE = {name: "Game", entry: "src/game.ts"};
const CODE_PATH = "editor/extensions.ts";
const IMAGE_PATH = "art/logo.png";
const HOSTED_FOLDERS = ["examples/flock", "examples/tower", "examples/flock/more"];
const EMPTY_FOLDER = "examples/empty";
const CREDIT_SPLASH = {durationMs: DEFAULT_SPLASH_DURATION_MS, skippable: true};
const OUTSIDE = "must be a relative path that stays inside the project folder";
const SPLASH_FORMS = `"splash" must be true, false or an object {"image"?, "text"?, "durationMs"?, "skippable"?} when present`;
const SPLASH_DURATIONS = `"splash.durationMs" must be a number of milliseconds from 500 to 10000`;
const PIXEL_SCALES = `"targets.window.pixelScale" must be a whole number of device pixels per framebuffer pixel from 1 to 16`;
const PORTS = `"targets.server.port" must be a whole number from 0 (any free port) to 65535`;
const UI_FONTS = `"uiFont" must be "system" or "pixel" when present (UI text on the pixels and gpu backends)`;

type Settings = Readonly<Record<string, unknown>>;

function exists(path: string): boolean {
    return [BASE.entry, CODE_PATH, IMAGE_PATH, EMPTY_FOLDER, ...HOSTED_FOLDERS, ...HOSTED_FOLDERS.map(folder => `${folder}/${PROJECT_MANIFEST_FILE}`)].includes(path);
}

function validated(settings: Settings): ProjectManifestValidation {
    return validateProjectManifest(JSON.stringify({...BASE, ...settings}), exists);
}

function problemsOf(validation: ProjectManifestValidation): readonly string[] {
    return validation.ok ? [] : validation.problems;
}

describe("project paths", () => {
    test("relative paths normalise and anything leaving the folder is rejected", () => {
        expect(["./src//game.ts", "src\\game.ts"].map(projectRelativePath)).toEqual(["src/game.ts", "src/game.ts"]);
        for (const outside of ["../game.ts", "src/../../game.ts", "/etc/passwd", "C:/game.ts", "..\\game.ts", "game\0.ts", ".", ""]) expect(projectRelativePath(outside)).toBeUndefined();
    });

    test("extensions are lower-cased and a leading dot is not an extension", () => {
        expect(["a/B.TS", "scenes/main.scene.json", ".gitignore"].map(projectFileExtension)).toEqual([".ts", ".json", ""]);
    });
});

describe("validateProjectManifest", () => {
    const accepted: readonly (readonly [settings: Settings, manifest: Settings])[] = [
        [{}, {}],
        [{entry: undefined}, {entry: undefined}],
        [{name: " Game ", entry: "./src/game.ts", startScene: "scenes/main.scene.json"}, {startScene: "scenes/main.scene.json"}],
        [
            {resources: [{type: " SwarmTuning ", path: "./data\\swarm.tuning.asset.json"}, {type: "SwarmState", path: "data/state.asset.json"}]},
            {resources: [{type: "SwarmTuning", path: "data/swarm.tuning.asset.json"}, {type: "SwarmState", path: "data/state.asset.json"}]},
        ],
        [{resources: []}, {resources: []}],
        [{schemas: {exclude: [" Debug ", "Cheat"]}}, {schemas: {exclude: ["Debug", "Cheat"]}}],
        [{schemas: {}}, {schemas: {exclude: []}}],
        [{systems: {include: [" MotionSystem "], exclude: [" DebugSystem "]}}, {systems: {include: ["MotionSystem"], exclude: ["DebugSystem"]}}],
        [{systems: {}}, {systems: {include: [], exclude: []}}],
        [{keep: [" PointLight ", "Random"]}, {keep: ["PointLight", "Random"]}],
        [{uiFont: "pixel"}, {uiFont: "pixel"}],
        [{uiFont: "system"}, {uiFont: "system"}],
        ...["any", "landscape", "portrait"].map((orientation): [Settings, Settings] => [{orientation}, {orientation}]),
        ...[true, false].map((keepScreenOn): [Settings, Settings] => [{keepScreenOn}, {keepScreenOn}]),
        [{editorExtensions: " ./editor\\extensions.ts "}, {editorExtensions: CODE_PATH}],
        [{splash: false}, {}],
        [{splash: true}, {splash: CREDIT_SPLASH}],
        [{splash: {}}, {splash: CREDIT_SPLASH}],
        [{splash: {image: " ./art\\logo.png ", text: " Studio "}}, {splash: {...CREDIT_SPLASH, image: IMAGE_PATH, text: "Studio"}}],
        [{splash: {durationMs: 500, skippable: false}}, {splash: {durationMs: 500, skippable: false}}],
        [{splash: {durationMs: 10000}}, {splash: {durationMs: 10000, skippable: true}}],
        [{targets: {terminal: {}, web: {backend: "gpu", pixelScale: 2}}}, {targets: {web: {backend: "gpu", pixelScale: 2}, terminal: {}}}],
        ...[true, false].map((installable): [Settings, Settings] => [{targets: {web: {installable, backend: "gpu"}}}, {targets: {web: {backend: "gpu", installable}}}]),
        [{targets: {window: {pixelScale: 16}, server: {}}}, {targets: {window: {pixelScale: 16}, server: {}}}],
        [{targets: {server: {port: 0}}}, {targets: {server: {port: 0}}}],
        [{targets: {server: {port: 65535}}}, {targets: {server: {port: 65535}}}],
        [{projects: []}, {projects: []}],
        [{projects: [" ./examples\\flock ", "examples/tower"]}, {projects: ["examples/flock", "examples/tower"]}],
    ];
    for (const [settings, manifest] of accepted) {
        test(`accepts ${JSON.stringify(settings)}, normalised and with defaults`, () => expect(validated(settings)).toEqual({ok: true, manifest: {...BASE, ...manifest}}));
    }

    const refused: readonly (readonly [settings: Settings, ...problems: string[]])[] = [
        [{name: undefined}, `"name" is missing: give the project a name`],
        [
            {name: "", entry: "../outside.ts", startScene: 3},
            `"name" must be a non-empty string, got ""`,
            `"entry" "../outside.ts" ${OUTSIDE}`,
            `"startScene" must be a non-empty string path when present, got 3`,
        ],
        [{entry: ""}, `"entry" must be a non-empty string path, got ""`],
        [{entry: "game.json"}, `"entry" "game.json" must name a .ts, .tsx, .js, .mjs module`],
        [{entry: "missing.ts"}, `"entry" names missing.ts, which does not exist in the project folder`],
        [{editorExtensions: "editor/missing.ts"}, `"editorExtensions" names editor/missing.ts, which does not exist in the project folder`],
        [{startScene: "main.json"}, `"startScene" "main.json" must name a .scene.json file`],
        [{startScene: "/main.scene.json"}, `"startScene" "/main.scene.json" ${OUTSIDE}`],
        [{resources: {type: "A"}}, `"resources" must be an array of {"type", "path"} objects when present, got {"type":"A"}`],
        [
            {
                resources: [
                    "data/a.asset.json",
                    {path: "data/a.asset.json"},
                    {type: "Tuning", path: "../outside.asset.json"},
                    {type: "Other", path: "data/other.json"},
                    {type: "Tuning", path: 3},
                    {type: "Fine", path: "data/fine.asset.json"},
                ],
            },
            `"resources[0]" must be an object {"type", "path"}, got "data/a.asset.json"`,
            `"resources[1].type" must name a registered resource type, got undefined`,
            `"resources[2].path" "../outside.asset.json" ${OUTSIDE}`,
            `"resources[3].path" "data/other.json" must name a .asset.json file`,
            `"resources[4].type" "Tuning" is already bound by "resources[2]"`,
            `"resources[4].path" must be a non-empty string path, got 3`,
        ],
        [{schemas: ["Debug"]}, `"schemas" must be an object {"exclude": [type names]} when present, got ["Debug"]`],
        [
            {schemas: {include: ["Debug"], exclude: "Debug"}},
            `"schemas.include" is not a setting: the schema list already holds every type the project reaches, and "keep" holds types only named at runtime`,
            `"schemas.exclude" must be an array of type names, got "Debug"`,
        ],
        [{systems: "DebugSystem"}, `"systems" must be an object {"include": [type names], "exclude": [type names]} when present, got "DebugSystem"`],
        [
            {systems: {include: ["MotionSystem", " ", 3], exclude: [false]}},
            `"systems.include[1]" must be a non-empty type name, got " "`,
            `"systems.include[2]" must be a non-empty type name, got 3`,
            `"systems.exclude[0]" must be a non-empty type name, got false`,
        ],
        [{keep: "PointLight"}, `"keep" must be an array of type names, got "PointLight"`],
        [{keep: ["PointLight", ""]}, `"keep[1]" must be a non-empty type name, got ""`],
        [{uiFont: "mono"}, `${UI_FONTS}, got "mono"`],
        [{orientation: "sideways"}, `"orientation" must be one of any, landscape, portrait when present, got "sideways"`],
        [{keepScreenOn: "no"}, `"keepScreenOn" must be true or false when present, got "no"`],
        [{splash: "yes"}, `${SPLASH_FORMS}, got "yes"`],
        [{splash: []}, `${SPLASH_FORMS}, got []`],
        [{splash: null}, `${SPLASH_FORMS}, got null`],
        [
            {splash: {colour: "red", text: " ", durationMs: 499, skippable: "no"}},
            `"splash.colour" is not a splash setting; the settings are image, text, durationMs, skippable`,
            `"splash.text" must be a non-empty string, got " "`,
            `${SPLASH_DURATIONS}, got 499`,
            `"splash.skippable" must be true or false, got "no"`,
        ],
        [{splash: {durationMs: 10001}}, `${SPLASH_DURATIONS}, got 10001`],
        [{splash: {durationMs: "2000"}}, `${SPLASH_DURATIONS}, got "2000"`],
        [{splash: {image: ""}}, `"splash.image" must be a non-empty string path, got ""`],
        [{splash: {image: "../logo.png"}}, `"splash.image" "../logo.png" ${OUTSIDE}`],
        [{splash: {image: "art/logo.gif"}}, `"splash.image" "art/logo.gif" must name a .png, .jpg, .jpeg, .ppm, .pattern.json image`],
        [{splash: {image: "art/missing.png"}}, `"splash.image" names art/missing.png, which does not exist in the project folder`],
        [{targets: ["web"]}, `"targets" must be an object keyed by target (web, window, terminal, server), each holding that target's settings when present, got ["web"]`],
        [{targets: {}}, `"targets" lists no target; name at least one of web, window, terminal, server, or remove it to build for every render target`],
        [
            {targets: {mobile: {}, web: {zoom: 2}, window: true}},
            `"targets.mobile" is not a target; the targets are web, window, terminal, server`,
            `"targets.web.zoom" is not a target setting; the settings are backend, pixelScale, installable`,
            `"targets.window" must be an object {"backend"?, "pixelScale"?} ({} keeps the defaults), got true`,
        ],
        [
            {targets: {web: {backend: "vulkan"}, terminal: {backend: "pixels", pixelScale: 2}}},
            `"targets.web.backend" must be one of cells, pixels, gpu (the backends the web target renders with), got "vulkan"`,
            `"targets.terminal.backend" must be one of cells (the backends the terminal target renders with), got "pixels"`,
            `"targets.terminal.pixelScale": the terminal target draws cells, so it has no pixel scale; remove it`,
        ],
        ...[0, 17, 1.5, "2", null].map((pixelScale): [Settings, string] => [{targets: {window: {pixelScale}}}, `${PIXEL_SCALES}, got ${JSON.stringify(pixelScale)}`]),
        ...["false", 0, null].map((installable): [Settings, string] => [{targets: {web: {installable}}}, `"targets.web.installable" must be true or false, got ${JSON.stringify(installable)}`]),
        [
            {targets: {window: {installable: false}, terminal: {installable: true}}},
            `"targets.window.installable": only the web target is installed from a page, so the window target has no such setting; remove it`,
            `"targets.terminal.installable": only the web target is installed from a page, so the terminal target has no such setting; remove it`,
        ],
        [{targets: {web: 3}}, `"targets.web" must be an object {"backend"?, "pixelScale"?, "installable"?} ({} keeps the defaults), got 3`],
        ...[-1, 65536, 80.5, "7777", null].map((port): [Settings, string] => [{targets: {server: {port}}}, `${PORTS}, got ${JSON.stringify(port)}`]),
        [{targets: {server: {backend: "cells"}}}, `"targets.server.backend" is not a server setting; the settings are port, lastingWorld`],
        [{targets: {server: {lastingWorld: {maxPlayers: 0}}}}, `"targets.server.lastingWorld" must be {"maxPlayers": <a whole number from 1 to 2000>}, got {"maxPlayers":0}`],
        [{targets: {server: {lastingWorld: true}}}, `"targets.server.lastingWorld" must be {"maxPlayers": <a whole number from 1 to 2000>}, got true`],
        [{targets: {server: true}}, `"targets.server" must be an object {"port"?, "lastingWorld"?} ({} keeps the defaults), got true`],
        [{projects: "examples/flock"}, `"projects" must be an array of project folders below this one when present, got "examples/flock"`],
        [
            {projects: ["", 3, "../flock", ".", "examples/missing", EMPTY_FOLDER]},
            `"projects[0]" must be a non-empty folder path, got ""`,
            `"projects[1]" must be a non-empty folder path, got 3`,
            `"projects[2]" "../flock" must be a relative path to a folder below the project folder`,
            `"projects[3]" "." must be a relative path to a folder below the project folder`,
            `"projects[4]" names examples/missing, which does not exist in the project folder`,
            `"projects[5]" names examples/empty, which has no ${PROJECT_MANIFEST_FILE}`,
        ],
        [
            {projects: ["examples/flock", "examples/flock/more", "./examples/flock"]},
            `"projects[1]" "examples/flock/more" is inside "projects[0]"; list projects that are not inside each other`,
            `"projects[2]" "examples/flock" is already listed by "projects[0]"`,
        ],
    ];
    for (const [settings, ...problems] of refused) {
        test(`names every problem in ${JSON.stringify(settings)}`, () => expect(problemsOf(validated(settings))).toEqual(problems));
    }

    test("a missing file, invalid JSON and a non-object each name the problem", () => {
        expect(problemsOf(validateProjectManifest(undefined))).toEqual([`${PROJECT_MANIFEST_FILE} is missing: this folder is not a JsEngine project`]);
        expect(problemsOf(validateProjectManifest("{name: 1"))[0].startsWith(`${PROJECT_MANIFEST_FILE} is not valid JSON`)).toBe(true);
        expect(problemsOf(validateProjectManifest("[1]"))).toEqual([`${PROJECT_MANIFEST_FILE} must hold a JSON object, got [1]`]);
    });

    test("without a file check, files that may not exist are accepted", () => {
        expect(problemsOf(validateProjectManifest(JSON.stringify({name: "Game", entry: "missing.ts", splash: {image: "art/unchecked.PNG"}})))).toEqual([]);
    });
});
