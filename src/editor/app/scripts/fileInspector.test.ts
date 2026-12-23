import {afterEach, beforeEach, describe, expect, MemoryHostCommandPlayer, MemoryPlatform, test} from "@jsengine/engine/testing";
import {EASE_CURVE_FILE_FORMAT, EASE_CURVE_FILE_VERSION} from "@jsengine/engine/animation";
import type {EaseCurveKey} from "@jsengine/engine/animation";
import {AUDIO_OPCODES, audioClipSidecarPathOf} from "@jsengine/engine/audio";
import type {Entity} from "@jsengine/engine/core";
import {UiInteractable, UiRect, UiText, UiToggle} from "@jsengine/engine/ui";
import {CURVE_PRESETS, UiCurveGraph} from "@jsengine/engine/ui/curve";
import {curveFileKeys} from "../../model/curveEditing";
import type {EditorSessionExtras} from "../../model/editorSession";
import {FakeInspectedWorld} from "../../model/fakeInspectedWorld";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {CollabRole} from "../../project/collabProtocol";
import {openFakeWorkspace} from "./appTestWorkspace";
import {AUDIO_PREVIEW_TEST_SYSTEMS, AudioTestPlayer} from "./audioTestPlayer";
import {dragCurveKey} from "./curveGraphTestInput";
import {FieldFormTestWorld} from "./fieldFormTestHarness";
import {EditorAppFileInspectorSystem} from "./fileInspector";
import {schema} from "./inspectorFixtures";
import {INSPECTOR_PANEL_NAME, INSPECTOR_PANEL_SCHEMAS} from "./inspectorPanelTestSchemas";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 40;
const NOTES_PATH = "docs/notes.md";
const HOP_PATH = "curves/hop.curve.json";
const HOP_KEYS: readonly EaseCurveKey[] = [{time: 0, value: 0, inTangent: 0, outTangent: 4}, {time: 1, value: 1, inTangent: 0, outTangent: 0}];
const HOP_TEXT = JSON.stringify({format: EASE_CURVE_FILE_FORMAT, version: EASE_CURVE_FILE_VERSION, keys: HOP_KEYS});
const HONK_PATH = "sounds/honk.wav";
const HONK_SETTINGS_PATH = audioClipSidecarPathOf(HONK_PATH);
const LAST_KEY = 1;
const [LINEAR] = CURVE_PRESETS;

describe("the Inspector's file page", () => {
    let app: FieldFormTestWorld;
    let files: MemoryProjectTree;
    let inspected: FakeInspectedWorld;

    beforeEach(() => {
        files = new MemoryProjectTree();
        inspected = new FakeInspectedWorld();
        app = new FieldFormTestWorld(new MemoryPlatform(), {
            panelName: INSPECTOR_PANEL_NAME, schemas: INSPECTOR_PANEL_SCHEMAS, systems: [...AUDIO_PREVIEW_TEST_SYSTEMS, EditorAppFileInspectorSystem], screenWidth: SCREEN_WIDTH, screenHeight: SCREEN_HEIGHT,
        });
    });

    afterEach(() => app.dispose());

    async function inspect(path: string, text: string, extras: EditorSessionExtras = {}): Promise<void> {
        await files.write(path, text);
        openFakeWorkspace(app.project, inspected.client, files, extras);
        await app.settle();
        await app.project.workspace!.openProjectFile(path);
        await app.settle();
    }

    const textAt = (name: string): string | undefined => {
        const {entityManager} = app.world, text = app.entitiesNamed(`fileInspector.${name}`)[0];
        return text === undefined ? undefined : entityManager.getComponent<UiText>(text, UiText)?.text;
    };
    const graph = (): Entity => app.entityNamed("fileInspector.curveGraph");
    const shownKeys = (): readonly EaseCurveKey[] | undefined => app.component(graph(), UiCurveGraph).curve?.keys;
    const savedKeys = (): readonly EaseCurveKey[] => curveFileKeys(files.text(HOP_PATH)!);

    test("a file shows its name, kind and size, and nothing once it is no longer inspected", async () => {
        await inspect(NOTES_PATH, "hello");
        expect(["notes.md", "5 B"].map(text => app.shownTexts().includes(text))).toEqual([true, true]);
        app.project.workspace!.inspectFile(undefined);
        await app.settle();
        expect([app.shownTexts().includes("notes.md"), app.world.entityManager.isEnabled(app.entity("fileInspector"))]).toEqual([false, false]);
    });

    test("a curve file is edited in place: a drag writes the file once and undo brings the old text back", async () => {
        await inspect(HOP_PATH, HOP_TEXT);
        expect(shownKeys()).toEqual(HOP_KEYS);
        const writesBefore = files.log.length;
        await dragCurveKey(app, graph(), LAST_KEY, 0, 4);
        expect([files.log.slice(writesBefore), savedKeys()[LAST_KEY].value < 1, savedKeys()]).toEqual([[`write ${HOP_PATH}`], true, shownKeys()]);
        const undo = app.project.workspace!.undo;
        expect(undo.undoLabel).toBe("Move Curve Key");
        await app.click(app.entityNamed(`fileInspector.curvePreset${LINEAR.name}`));
        expect([savedKeys(), undo.undoLabel]).toEqual([LINEAR.keys, "Apply Linear Curve"]);
        for (let step = 0; step < 2; step++) await app.project.workspace!.undoLast();
        files.announce([HOP_PATH]);
        await app.settle();
        expect([files.text(HOP_PATH), shownKeys()]).toEqual([HOP_TEXT, HOP_KEYS]);
    });

    test("a guest sees the curve but cannot edit it", async () => {
        await inspect(HOP_PATH, HOP_TEXT, {role: CollabRole.Guest});
        expect([shownKeys(), app.component(graph(), UiInteractable).disabled, app.shownTexts().includes(LINEAR.name)]).toEqual([HOP_KEYS, true, false]);
        await dragCurveKey(app, graph(), LAST_KEY, 0, 4);
        expect(files.text(HOP_PATH)).toBe(HOP_TEXT);
    });

    test("a curve file that cannot be read says why, and shows its graph once it is repaired", async () => {
        await inspect(HOP_PATH, "{");
        expect([app.world.entityManager.isEnabled(graph()), app.shownTexts().some(text => text.includes(HOP_PATH))]).toEqual([false, true]);
        await files.write(HOP_PATH, HOP_TEXT);
        files.announce([HOP_PATH]);
        await app.settle();
        expect([app.world.entityManager.isEnabled(graph()), shownKeys()]).toEqual([true, HOP_KEYS]);
    });

    test("a script shows its types and exports with their lines, and which components the running project knows", async () => {
        inspected.schemas.push(schema("Spin", []));
        await inspect("scripts/spin.ts", [
            `componentSchema(Spin, "Spin").build();`,
            `componentSchema(Lost, "LostThing").build();`,
            `export class SpinSystem extends System {}`,
            `export function spin(): void {}`,
        ].join("\n"));
        const rowOf = (name: string) => ["name", "type", "category", "line"].map(part => textAt(`outline-${name}-${part}`));
        expect([textAt("outline-component"), rowOf("component-Spin"), rowOf("component-Lost")]).toEqual(["Components (2)", ["Spin", undefined, "Game", ":1"], ["Lost", `"LostThing"`, "not registered", ":2"]]);
        expect([rowOf("system-SpinSystem"), rowOf("function-spin")]).toEqual([["SpinSystem", undefined, undefined, ":3"], ["spin", undefined, undefined, ":4"]]);
    });

    test("an image shows its picture as large as fits and its size, and follows a change of the file", async () => {
        const pixels = (width: number, height: number) => `P6\n${width} ${height}\n255\n${"abc".repeat(width * height)}`;
        await inspect("sprites/dot.ppm", pixels(2, 1));
        const pictureBox = () => app.component(app.entityNamed("fileInspector.picture"), UiRect);
        expect([app.shownTexts().includes("2 × 1"), pictureBox().height > 1]).toEqual([true, true]);
        await files.write("sprites/dot.ppm", pixels(1, 3));
        files.announce(["sprites/dot.ppm"]);
        await app.settle();
        expect([app.shownTexts().includes("1 × 3"), pictureBox().height]).toEqual([true, 14]);
    });

    test("a text file shows its first lines, a scene how many entities it has, and a broken or huge file says so", async () => {
        await inspect("docs/long.md", Array.from({length: 40}, (_, line) => `line ${line}`).join("\r\n"));
        expect(app.shownTexts().filter(text => text.startsWith("line")).length).toBe(12);
        await inspect("scenes/one.scene.json", `{"format": "jsengine-scene", "version": 3, "entities": [{"id": 1, "name": "A", "enabled": true, "components": {}}, {"id": 2, "name": "B", "enabled": true, "components": {"Parent": {"entity": 1}}}]}`);
        expect(["factEntitiesValue", "factRoot entitiesValue"].map(textAt)).toEqual(["2", "1"]);
        await inspect("scenes/broken.scene.json", "{");
        expect(app.shownTexts().some(text => text.includes("scenes/broken.scene.json"))).toBe(true);
        await inspect("docs/huge.md", "x".repeat(70_000));
        expect(app.shownTexts().includes("Larger than 64.0 KB, so its contents are not shown.")).toBe(true);
    });

    const preload = (): Entity => app.entityNamed("fileInspector.clipPreload");
    const preloadShown = (): readonly boolean[] => [app.component(preload(), UiToggle).on, app.component(preload(), UiInteractable).disabled];

    test("a sound file shows how long it is, measured without playing it, and measures it again when the file changes", async () => {
        const player = new AudioTestPlayer(app.world, new MemoryHostCommandPlayer());
        await inspect(HONK_PATH, "honk");
        expect([player.countOf(AUDIO_OPCODES.loadClip), player.countOf(AUDIO_OPCODES.play)]).toEqual([1, 0]);
        player.decoded(player.lastClipOf(AUDIO_OPCODES.loadClip), 1.5);
        await app.settle();
        expect([app.shownTexts().includes("Duration: 1.50 s"), player.countOf(AUDIO_OPCODES.unloadClip)]).toEqual([true, 1]);
        await files.write(HONK_PATH, "longer honk");
        files.announce([HONK_PATH]);
        await app.settle();
        player.decoded(player.lastClipOf(AUDIO_OPCODES.loadClip), 2);
        await app.settle();
        expect(app.shownTexts().includes("Duration: 2.00 s")).toBe(true);
        await app.click(app.entityNamed("fileInspector.clipPreview"));
        expect(player.countOf(AUDIO_OPCODES.play)).toBe(1);
    });

    test("Preload is saved in the clip's settings file and undo takes it back", async () => {
        await inspect(HONK_PATH, "honk");
        expect(preloadShown()).toEqual([true, false]);
        await app.click(preload());
        files.announce([HONK_SETTINGS_PATH]);
        await app.settle();
        expect([JSON.parse(files.text(HONK_SETTINGS_PATH)!).preload, preloadShown(), app.project.workspace!.undo.undoLabel]).toEqual([false, [false, false], "Load on Demand honk.wav"]);
        await app.project.workspace!.undoLast();
        files.announce([HONK_SETTINGS_PATH]);
        await app.settle();
        expect([files.text(HONK_SETTINGS_PATH), preloadShown()]).toEqual([undefined, [true, false]]);
    });

    test("a guest cannot change Preload, and a settings file that cannot be read says why", async () => {
        await files.write(HONK_SETTINGS_PATH, "{");
        await inspect(HONK_PATH, "honk");
        expect([preloadShown(), app.shownTexts().some(text => text.includes(HONK_SETTINGS_PATH))]).toEqual([[false, true], true]);
        await files.remove(HONK_SETTINGS_PATH);
        files.announce([HONK_SETTINGS_PATH]);
        await inspect(HONK_PATH, "honk", {role: CollabRole.Guest});
        expect(preloadShown()).toEqual([true, true]);
    });
});
