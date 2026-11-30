import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {TweenPosition, TweenPositionCurve} from "../../../engine/animation";
import type {EaseCurveKey} from "../../../engine/animation/easeCurve";
import {EASE_CURVE_ASSET_TYPE_NAME} from "../../../engine/animation/easeCurveAssetType";
import {EASE_CURVE_FILE_FORMAT, EASE_CURVE_FILE_VERSION} from "../../../engine/animation/easeCurveFile";
import {NULL_ENTITY} from "../../../engine/core";
import type {Entity} from "../../../engine/core";
import {Vec3} from "../../../engine/math/types/vec";
import type {SceneJsonValue} from "../../../engine/scene";
import {LocalPosition} from "../../../engine/translation/localPosition";
import {assetValueViewFactory} from "../../page/assetValueViews";
import {curveFileTextWithKeys, curvePreset, EASE_IN_PRESET_NAME, inlineCurveValue, LINEAR_PRESET_NAME, withKeyMoved} from "../../page/curveEditing";
import {MOVE_KEY_LABEL} from "../../page/curveGraph";
import type {EditorSession} from "../../page/editorSession";
import {EditorWorkspace} from "../../page/editorWorkspace";
import {LINEAR_CURVE_VALUE} from "../../page/tweenCurveCompanions";
import {HOLDS_NO_ENTITIES} from "../../page/undoStack";
import type {FieldChange} from "../../page/undoStack";
import type {ProjectEntry, ProjectFileChange, ProjectFileSystem} from "../../project/projectFileSystem";
import {ask, disposeEditorWorlds, editorWorld, fieldsOf} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const TWEEN = "TweenPosition";
const COMPANION = "TweenPositionCurve";
const CURVE_KEY = "curve";
const EASE_KEY = "ease";
const EDIT_EASE_LABEL = "Edit TweenPosition.ease";
const EDIT_CURVE_LABEL = "Edit TweenPositionCurve.curve";
const DRAG_GESTURE = "curve:drag";
const DURATION_MS = 500;
const TARGET_X = 4;
const PROJECT_NAME = "Curves";
const NO_START_SCENE = null;
const HOP_PATH = "curves/hop.curve.json";
const BROKEN_PATH = "curves/broken.curve.json";
const MISSING_PATH = "curves/missing.curve.json";
const CLOSE_DIGITS = 6;
const UNCHANGED_TEXT = (text: string): string => text;

const LINEAR = curvePreset(LINEAR_PRESET_NAME)!.keys;
const EASE_IN = curvePreset(EASE_IN_PRESET_NAME)!.keys;
const HOP_FILE_TEXT = JSON.stringify({format: EASE_CURVE_FILE_FORMAT, version: EASE_CURVE_FILE_VERSION, keys: LINEAR}, null, "\t") + "\n";

class MemoryProjectFiles implements ProjectFileSystem {
    public readonly rootLabel = "curves";
    public readonly texts = new Map<string, string>();
    public writes = 0;

    public constructor(files: Readonly<Record<string, string>>) {
        for (const [path, text] of Object.entries(files)) this.texts.set(path, text);
    }

    public async list(): Promise<readonly ProjectEntry[]> {
        return [...this.texts].map(([path, text]): ProjectEntry => ({path, kind: "file", size: text.length, mtimeMs: this.writes}));
    }

    public async read(path: string): Promise<Uint8Array> {
        return new TextEncoder().encode(await this.readText(path));
    }

    public async readText(path: string): Promise<string> {
        const text = this.texts.get(path);
        if (text === undefined) throw new Error(`No file ${path}`);
        return text;
    }

    public async write(path: string, contents: Uint8Array | string): Promise<void> {
        this.writes++;
        this.texts.set(path, typeof contents === "string" ? contents : new TextDecoder().decode(contents));
    }

    public async remove(path: string): Promise<void> {
        this.texts.delete(path);
    }

    public async rename(from: string, to: string): Promise<void> {
        const text = await this.readText(from);
        this.texts.delete(from);
        this.texts.set(to, text);
    }

    public async makeDirectory(): Promise<void> {
        return;
    }

    public onChange(_listener: (change: ProjectFileChange) => void): () => void {
        return () => undefined;
    }
}

interface CurvePage {
    readonly harnessed: Harnessed;
    readonly workspace: EditorWorkspace;
    readonly files: MemoryProjectFiles;
    readonly entity: Entity;
}

const pages: EditorWorkspace[] = [];

afterEach(() => {
    for (const workspace of pages.splice(0)) workspace.stop();
    disposeEditorWorlds();
});

function pageDocument(): Document {
    const stored = new Map<string, string>();
    const localStorage = {getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value)};
    return {defaultView: {localStorage}, addEventListener: () => undefined, removeEventListener: () => undefined} as unknown as Document;
}

async function curvePage(): Promise<CurvePage> {
    let entity = NULL_ENTITY;
    const harnessed = editorWorld(world => {
        entity = world.entityManager.createEntity("mover", [new LocalPosition()]);
        TweenPosition.start(world.entityManager, entity, Vec3.alloc(TARGET_X, 0, 0), DURATION_MS);
    });
    const files = new MemoryProjectFiles({[HOP_PATH]: HOP_FILE_TEXT, [BROKEN_PATH]: "{"});
    const session: EditorSession = {
        client: harnessed.client,
        events: {onEvent: () => () => undefined},
        files,
        project: {name: PROJECT_NAME, startScene: NO_START_SCENE},
    };
    const workspace = new EditorWorkspace(session, pageDocument());
    pages.push(workspace);
    await workspace.loadSchemas();
    return {harnessed, workspace, files, entity};
}

function change(entity: Entity, typeName: string, key: string, before: SceneJsonValue, after: SceneJsonValue): FieldChange {
    return {entity, typeName, key, before, after, entityShape: HOLDS_NO_ENTITIES};
}

async function curveOf(page: CurvePage): Promise<unknown> {
    return fieldsOf(await ask(page.harnessed, {op: "getEntity", entity: page.entity}), COMPANION)?.[CURVE_KEY];
}

function worldCurveAt(page: CurvePage, time: number): number | undefined {
    return page.harnessed.world.entityManager.getComponent<TweenPositionCurve>(page.entity, TweenPositionCurve)?.curve?.evaluate(time);
}

function movedLast(keys: readonly EaseCurveKey[], value: number): SceneJsonValue {
    return inlineCurveValue(withKeyMoved(keys, keys.length - 1, 1, value));
}

describe("curve editing in the editor", () => {
    test("a companion's curve is an easeCurve asset field with editable inline keys, and the inspector draws it with the curve view", async () => {
        const page = await curvePage();
        const curve = page.workspace.schemas.get(COMPANION)?.fields.find(field => field.key === CURVE_KEY);
        expect(curve?.kind).toBe("asset");
        expect(curve?.kind === "asset" ? [curve.assetType, curve.editableStruct?.typeName] : []).toEqual([EASE_CURVE_ASSET_TYPE_NAME, "EaseCurve"]);
        expect(assetValueViewFactory(EASE_CURVE_ASSET_TYPE_NAME)).toBeDefined();
        expect(assetValueViewFactory("spriteImage")).toBeUndefined();
    });

    test("a curve dragged under one gesture and a preset are one undo step each, and the world's curve follows every edit", async () => {
        const page = await curvePage();
        const {workspace, entity} = page;
        await workspace.setFields([change(entity, TWEEN, EASE_KEY, "Linear", "Curve")], EDIT_EASE_LABEL);
        expect(await curveOf(page)).toEqual(LINEAR_CURVE_VALUE);
        const depth = workspace.undo.depth;

        const halfway = movedLast(LINEAR, 0.8), dropped = movedLast(LINEAR, 0.5);
        await workspace.setFields([change(entity, COMPANION, CURVE_KEY, LINEAR_CURVE_VALUE, halfway)], EDIT_CURVE_LABEL, DRAG_GESTURE);
        await workspace.setFields([change(entity, COMPANION, CURVE_KEY, halfway, dropped)], EDIT_CURVE_LABEL, DRAG_GESTURE);
        workspace.endGesture(DRAG_GESTURE);
        expect(worldCurveAt(page, 1)).toBe(0.5);
        const easeIn = inlineCurveValue(EASE_IN);
        await workspace.setFields([change(entity, COMPANION, CURVE_KEY, dropped, easeIn)], EDIT_CURVE_LABEL);
        expect(workspace.undo.depth).toBe(depth + 2);
        expect(worldCurveAt(page, 0.5)).toBeCloseTo(0.25, CLOSE_DIGITS);

        await workspace.undoLast();
        expect(await curveOf(page)).toEqual(dropped);
        await workspace.undoLast();
        expect(await curveOf(page)).toEqual(LINEAR_CURVE_VALUE);
        expect(worldCurveAt(page, 1)).toBe(1);
        await workspace.redoLast();
        expect(await curveOf(page)).toEqual(dropped);
    });

    test("a curve file edit keeps the file's formatting and is one undo step, and undo and redo restore each text exactly", async () => {
        const page = await curvePage();
        const {workspace, files} = page;
        const moved = withKeyMoved(LINEAR, 1, 1, 0.5);
        expect(await workspace.editProjectFile(HOP_PATH, MOVE_KEY_LABEL, text => curveFileTextWithKeys(text, moved, HOP_PATH))).toBe(true);
        const edited = files.texts.get(HOP_PATH)!;
        expect(edited).toBe(curveFileTextWithKeys(HOP_FILE_TEXT, moved));
        expect(edited.includes("\n\t\"keys\"")).toBe(true);
        expect([workspace.undo.depth, workspace.undo.undoLabel]).toEqual([1, MOVE_KEY_LABEL]);

        await workspace.undoLast();
        expect(files.texts.get(HOP_PATH)).toBe(HOP_FILE_TEXT);
        await workspace.redoLast();
        expect(files.texts.get(HOP_PATH)).toBe(edited);
    });

    test("a file edit that changes nothing records nothing, and one that cannot apply writes nothing and reports it", async () => {
        const page = await curvePage();
        const {workspace, files} = page;
        expect(await workspace.editProjectFile(HOP_PATH, MOVE_KEY_LABEL, UNCHANGED_TEXT)).toBe(true);
        expect(await workspace.editProjectFile(BROKEN_PATH, MOVE_KEY_LABEL, text => curveFileTextWithKeys(text, EASE_IN, BROKEN_PATH))).toBe(false);
        expect([files.writes, workspace.undo.depth, files.texts.get(BROKEN_PATH)]).toEqual([0, 0, "{"]);
        expect(workspace.status.level).toBe("error");
    });

    test("opening a curve file from a field reveals it in the Project view and inspects it, a missing one only warns", async () => {
        const page = await curvePage();
        const {workspace} = page;
        workspace.select([page.entity]);
        await workspace.openProjectFile(`./${HOP_PATH}`);
        expect([workspace.revealedPath, workspace.inspectedFile?.path, workspace.selection]).toEqual([HOP_PATH, HOP_PATH, []]);
        workspace.inspectFile(undefined);
        await workspace.openProjectFile(MISSING_PATH);
        expect([workspace.inspectedFile, workspace.status.level]).toEqual([undefined, "warn"]);
    });
});
