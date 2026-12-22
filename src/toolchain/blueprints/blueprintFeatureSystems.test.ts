import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join} from "path";
import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {BLUEPRINT_FILE_FORMAT, BLUEPRINT_FILE_VERSION} from "../../engine/blueprints/blueprintFile";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {linkEnginePackages} from "../enginePackageLinks";
import {writeGeneratedFiles} from "../generate/generatedFiles";
import {GENERATED_SYSTEMS_FILE} from "../projectLayout";

type GraphNode = readonly [id: string, type: string, values?: Readonly<Record<string, unknown>>];
type GraphLink = readonly [from: string, to: string];

interface GraphFunction {
    readonly name: string;
    readonly nodes: readonly GraphNode[];
    readonly links: readonly GraphLink[];
}

interface FeatureCase {
    readonly feature: string;
    readonly nodes: readonly GraphNode[];
    readonly links: readonly GraphLink[];
    readonly brings: readonly string[];
    readonly functions?: readonly GraphFunction[];
    readonly scripts?: Readonly<Record<string, string>>;
}

const GENERATOR_TEST_TIMEOUT_MS = 60_000;
const FIXTURE_PREFIX = join(tmpdir(), "jsengine-blueprint-features-");
const BLUEPRINT_FILE = "blueprints/feature.blueprint.json";
const SCENE_FILE = "scenes/next.scene.json";
const SCENE_TEXT = JSON.stringify({format: "jsengine-scene", version: 3, entities: []});
const NODE_SPACING = 240;
const SPREAD_LIST = /\.\.\.([A-Z0-9_]+)/g;
const CLIP_VARIABLE = {name: "clip", type: "audioClip", default: null};
const TICK: GraphNode = ["tick", "event.tick"];
const SELF: GraphNode = ["self", "entity.self"];
const SAY_SCRIPT = "scripts/say.ts";
const SAY_SOURCE = "export function say(text: string): void {\n    console.log(text);\n}\n";
const folders: string[] = [];

function write(folder: string, path: string, text: string): void {
    mkdirSync(dirname(join(folder, path)), {recursive: true});
    writeFileSync(join(folder, path), text);
}

function nodesOf(nodes: readonly GraphNode[]): object[] {
    return nodes.map(([id, type, values = {}], index) => ({id, type, at: [index * NODE_SPACING, 0], values}));
}

function blueprintText(nodes: readonly GraphNode[], links: readonly GraphLink[], functions: readonly GraphFunction[] = []): string {
    return JSON.stringify({
        format: BLUEPRINT_FILE_FORMAT,
        version: BLUEPRINT_FILE_VERSION,
        component: {name: "Feature", category: "Features", requires: [], includeDisabled: false},
        variables: [CLIP_VARIABLE],
        settings: {after: [], before: [], roles: "ClientAndServer", predicted: false},
        nodes: nodesOf(nodes),
        links,
        functions: functions.map(each => ({...each, nodes: nodesOf(each.nodes)})),
    });
}

function generatedSystemLists(nodes: readonly GraphNode[], links: readonly GraphLink[], functions: readonly GraphFunction[] = [], scripts: Readonly<Record<string, string>> = {}): string[] {
    const folder = mkdtempSync(FIXTURE_PREFIX);
    folders.push(folder);
    linkEnginePackages(folder);
    write(folder, PROJECT_MANIFEST_FILE, JSON.stringify({name: "Features"}));
    write(folder, SCENE_FILE, SCENE_TEXT);
    for (const [path, text] of Object.entries(scripts)) write(folder, path, text);
    write(folder, BLUEPRINT_FILE, blueprintText(nodes, links, functions));
    writeGeneratedFiles(folder);
    return [...readFileSync(join(folder, GENERATED_SYSTEMS_FILE), "utf8").matchAll(SPREAD_LIST)].map(match => match[1]);
}

function tweenCase(type: string, to: unknown, brings: string): FeatureCase {
    return {feature: type, nodes: [TICK, SELF, ["start", type, {to}]], links: [["tick.then", "start.in"], ["self.entity", "start.entity"]], brings: [brings]};
}

function clipCase(type: string, brings: readonly string[]): FeatureCase {
    return {feature: type, nodes: [TICK, ["clip", "variable.get", {variable: "clip"}], ["play", type]], links: [["tick.then", "play.in"], ["clip.value", "play.clip"]], brings};
}

const BASELINE_NODES: readonly GraphNode[] = [TICK, ["say", "debug.print", {value: "tick"}]];
const BASELINE_LINKS: readonly GraphLink[] = [["tick.then", "say.in"]];

const CASES: readonly FeatureCase[] = [
    {feature: "physics.contactEntered", nodes: [["touched", "physics.contactEntered"], ["say", "debug.print"]], links: [["touched.then", "say.in"], ["touched.other", "say.value"]], brings: ["PHYSICS_SYSTEMS"]},
    {
        feature: "physics.raycast",
        nodes: [TICK, ["probe", "physics.raycast", {origin: [0, 0, 0], direction: [0, -1, 0], maxDistance: 10}], ["say", "debug.print", {value: "hit"}]],
        links: [["tick.then", "probe.in"], ["probe.hit", "say.in"]],
        brings: ["PHYSICS_SYSTEMS"],
    },
    tweenCase("tween.position", [0, 1, 0], "TWEEN_POSITION_SYSTEMS"),
    tweenCase("tween.rotation", [0, 0, 90], "TWEEN_ROTATION_SYSTEMS"),
    tweenCase("tween.scale", [2, 2, 2], "TWEEN_SCALE_SYSTEMS"),
    tweenCase("tween.spriteTint", 0, "TWEEN_SPRITE_TINT_SYSTEMS"),
    tweenCase("tween.spriteOpacity", 0, "TWEEN_SPRITE_OPACITY_SYSTEMS"),
    tweenCase("tween.uiOffset", [0, 8], "TWEEN_UI_OFFSET_SYSTEMS"),
    clipCase("audio.playOneShot", ["AUDIO_SYSTEMS"]),
    clipCase("audio.playMusic", ["AUDIO_SYSTEMS", "MUSIC_PLAYER_SYSTEMS"]),
    {feature: "audio.stopMusic", nodes: [TICK, ["silence", "audio.stopMusic"]], links: [["tick.then", "silence.in"]], brings: ["AUDIO_SYSTEMS", "MUSIC_PLAYER_SYSTEMS"]},
    {feature: "scene.load", nodes: [TICK, ["next", "scene.load", {scene: SCENE_FILE}]], links: [["tick.then", "next.in"]], brings: ["TASK_SYSTEMS"]},
    {feature: "app.quit", nodes: [TICK, ["leave", "app.quit"]], links: [["tick.then", "leave.in"]], brings: []},
    {feature: "ui.click", nodes: [["clicked", "ui.click"], ["say", "debug.print", {value: "clicked"}]], links: [["clicked.then", "say.in"]], brings: ["UI_INPUT_SYSTEMS"]},
    {
        feature: "event.custom",
        nodes: [TICK, SELF, ["raise", "event.raise", {event: "Feature.rang"}], ["rang", "event.custom", {event: "rang"}], ["say", "debug.print", {value: "rang"}]],
        links: [["tick.then", "raise.in"], ["self.entity", "raise.entity"], ["rang.then", "say.in"]],
        brings: [],
    },
    {
        feature: "function.call",
        nodes: [TICK, ["call", "function.call", {function: "shout"}]],
        links: [["tick.then", "call.in"]],
        functions: [{name: "shout", nodes: [["entry", "function.entry"], ["say", "debug.print", {value: "shout"}]], links: [["entry.then", "say.in"]]}],
        brings: [],
    },
    {feature: "script.call", nodes: [TICK, ["call", "script.call", {function: "scripts/say#say", text: "hi"}]], links: [["tick.then", "call.in"]], scripts: {[SAY_SCRIPT]: SAY_SOURCE}, brings: []},
];

let baseline: readonly string[] | undefined;

function baselineSystemLists(): readonly string[] {
    baseline ??= generatedSystemLists(BASELINE_NODES, BASELINE_LINKS);
    return baseline;
}

afterEach(() => {
    for (const folder of folders.splice(0)) rmSync(folder, {recursive: true, force: true});
});

describe("blueprint feature systems", () => {
    for (const {feature, nodes, links, brings, functions, scripts} of CASES) {
        test(`a project whose only use of ${feature} is one blueprint node gets ${brings.length === 0 ? "no system list" : brings.join(" and ")} and nothing else`, () => {
            const known = new Set(baselineSystemLists());
            const lists = generatedSystemLists(nodes, links, functions, scripts);
            expect(lists.filter(list => !known.has(list))).toEqual([...brings]);
            expect([...known].filter(list => !lists.includes(list))).toEqual([]);
        }, GENERATOR_TEST_TIMEOUT_MS);
    }
});
