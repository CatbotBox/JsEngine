import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {EASE_CURVE_FILE_FORMAT, EASE_CURVE_FILE_VERSION} from "@jsengine/engine/animation";
import type {EaseCurveKey} from "@jsengine/engine/animation";
import type {Entity} from "@jsengine/engine/core";
import {UiInteractable} from "@jsengine/engine/ui";
import {CURVE_PRESETS, UiCurveGraph} from "@jsengine/engine/ui/curve";
import {curveFileKeys} from "../../model/curveEditing";
import type {EditorSessionExtras} from "../../model/editorSession";
import {FakeInspectedWorld} from "../../model/fakeInspectedWorld";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {CollabRole} from "../../project/collabProtocol";
import {openFakeWorkspace} from "./appTestWorkspace";
import {dragCurveKey} from "./curveGraphTestInput";
import {FieldFormTestWorld} from "./fieldFormTestHarness";
import {EditorAppFileInspectorSystem} from "./fileInspector";
import {INSPECTOR_PANEL_NAME, INSPECTOR_PANEL_SCHEMAS} from "./inspectorPanelTestSchemas";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 40;
const NOTES_PATH = "docs/notes.md";
const HOP_PATH = "curves/hop.curve.json";
const HOP_KEYS: readonly EaseCurveKey[] = [{time: 0, value: 0, inTangent: 0, outTangent: 4}, {time: 1, value: 1, inTangent: 0, outTangent: 0}];
const HOP_TEXT = JSON.stringify({format: EASE_CURVE_FILE_FORMAT, version: EASE_CURVE_FILE_VERSION, keys: HOP_KEYS});
const LAST_KEY = 1;
const [LINEAR] = CURVE_PRESETS;

describe("the Inspector's file page", () => {
    let app: FieldFormTestWorld;
    let files: MemoryProjectTree;

    beforeEach(() => {
        files = new MemoryProjectTree();
        app = new FieldFormTestWorld(new MemoryPlatform(), {
            panelName: INSPECTOR_PANEL_NAME, schemas: INSPECTOR_PANEL_SCHEMAS, systems: [EditorAppFileInspectorSystem], screenWidth: SCREEN_WIDTH, screenHeight: SCREEN_HEIGHT,
        });
    });

    afterEach(() => app.dispose());

    async function inspect(path: string, text: string, extras: EditorSessionExtras = {}): Promise<void> {
        await files.write(path, text);
        openFakeWorkspace(app.project, new FakeInspectedWorld().client, files, extras);
        await app.settle();
        await app.project.workspace!.openProjectFile(path);
        await app.settle();
    }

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
});
