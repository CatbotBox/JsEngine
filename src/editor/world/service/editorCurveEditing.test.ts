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
import {CURVE_PRESETS, withKeyMoved} from "../../../engine/ui/curve/curveKeys";
import {curveFileTextWithKeys, inlineCurveValue} from "../../model/curveEditing";
import {EditorWorkspace} from "../../model/editorWorkspace";
import {projectTreeOf} from "../../model/memoryProjectTree";
import type {MemoryProjectTree} from "../../model/memoryProjectTree";
import {LINEAR_CURVE_COMPANION_VALUES, LINEAR_CURVE_VALUE} from "../../model/tweenCurveCompanions";
import {HOLDS_NO_ENTITIES} from "../../model/undoStack";
import type {FieldChange} from "../../model/undoStack";
import {ask, disposeEditorWorlds, editorWorld, fieldsOf, workspaceOver} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const TWEEN = "TweenPosition";
const COMPANION = "TweenPositionCurve";
const CURVE_KEY = "curve";
const EASE_KEY = "ease";
const EDIT_EASE_LABEL = "Edit TweenPosition.ease";
const EDIT_CURVE_LABEL = "Edit TweenPositionCurve.curve";
const MOVE_KEY_LABEL = "Move Curve Key";
const DRAG_GESTURE = "curve:drag";
const DURATION_MS = 500;
const TARGET_X = 4;
const HOP_PATH = "curves/hop.curve.json";
const BROKEN_PATH = "curves/broken.curve.json";
const MISSING_PATH = "curves/missing.curve.json";
const CLOSE_DIGITS = 6;
const UNCHANGED_TEXT = (text: string): string => text;

const HOP_CURVE_VALUES = {curve: {keys: [{time: 0, value: 0, inTangent: 0, outTangent: 2}, {time: 1, value: 0, inTangent: -2, outTangent: 0}]}};
const LINEAR = presetKeys("Linear");
const EASE_IN = presetKeys("Ease In");
const HOP_FILE_TEXT = JSON.stringify({format: EASE_CURVE_FILE_FORMAT, version: EASE_CURVE_FILE_VERSION, keys: LINEAR}, null, "\t") + "\n";

function presetKeys(name: string): readonly EaseCurveKey[] {
    return CURVE_PRESETS.find(preset => preset.name === name)!.keys;
}

interface CurvePage {
    readonly harnessed: Harnessed;
    readonly workspace: EditorWorkspace;
    readonly files: MemoryProjectTree;
    readonly entity: Entity;
}

afterEach(disposeEditorWorlds);

async function curvePage(): Promise<CurvePage> {
    let entity = NULL_ENTITY;
    const harnessed = editorWorld(world => {
        entity = world.entityManager.createEntity("mover", [new LocalPosition()]);
        TweenPosition.start(world.entityManager, entity, Vec3.alloc(TARGET_X, 0, 0), DURATION_MS);
    });
    const files = projectTreeOf({[HOP_PATH]: HOP_FILE_TEXT, [BROKEN_PATH]: "{"});
    const workspace = workspaceOver(harnessed, {files});
    await workspace.loadSchemas();
    return {harnessed, workspace, files, entity};
}

function change(entity: Entity, typeName: string, key: string, before: SceneJsonValue, after: SceneJsonValue): FieldChange {
    return {entity, typeName, key, before, after, entityShape: HOLDS_NO_ENTITIES};
}

async function curveOf(page: CurvePage): Promise<unknown> {
    return fieldsOf(await ask(page.harnessed, {op: "getEntity", entity: page.entity}), COMPANION)?.[CURVE_KEY];
}

async function easeAndCurveOf(page: CurvePage): Promise<[unknown, unknown]> {
    const details = await ask(page.harnessed, {op: "getEntity", entity: page.entity});
    return [fieldsOf(details, TWEEN)?.[EASE_KEY], fieldsOf(details, COMPANION)];
}

function worldCurveAt(page: CurvePage, time: number): number | undefined {
    return page.harnessed.world.entityManager.getComponent<TweenPositionCurve>(page.entity, TweenPositionCurve)?.curve?.evaluate(time);
}

function movedLast(keys: readonly EaseCurveKey[], value: number): SceneJsonValue {
    return inlineCurveValue(withKeyMoved(keys, keys.length - 1, 1, value));
}

describe("tween eases and curves edited in the editor", () => {
    test("picking the Curve ease adds a linear curve companion and any other ease removes it, each one undo step", async () => {
        const page = await curvePage();
        const {workspace, entity} = page;
        expect(await easeAndCurveOf(page)).toEqual(["Linear", undefined]);

        await workspace.setFields([change(entity, TWEEN, EASE_KEY, "Linear", "Curve")], EDIT_EASE_LABEL);
        expect(await easeAndCurveOf(page)).toEqual(["Curve", LINEAR_CURVE_COMPANION_VALUES]);
        expect([workspace.undo.depth, workspace.undo.undoLabel]).toEqual([1, EDIT_EASE_LABEL]);

        await workspace.setFields([change(entity, TWEEN, EASE_KEY, "Curve", "SineIn")], EDIT_EASE_LABEL);
        expect(await easeAndCurveOf(page)).toEqual(["SineIn", undefined]);
        expect(workspace.undo.depth).toBe(2);

        await workspace.undoLast();
        expect(await easeAndCurveOf(page)).toEqual(["Curve", LINEAR_CURVE_COMPANION_VALUES]);
        await workspace.undoLast();
        expect(await easeAndCurveOf(page)).toEqual(["Linear", undefined]);
        await workspace.redoLast();
        expect(await easeAndCurveOf(page)).toEqual(["Curve", LINEAR_CURVE_COMPANION_VALUES]);
    });

    test("leaving the Curve ease and undoing it brings back the curve the companion held", async () => {
        const page = await curvePage();
        const {workspace, entity} = page;
        await workspace.setFields([change(entity, TWEEN, EASE_KEY, "Linear", "Curve")], EDIT_EASE_LABEL);
        await ask(page.harnessed, {op: "setField", entity, typeName: COMPANION, key: "curve", value: HOP_CURVE_VALUES.curve});

        await workspace.setFields([change(entity, TWEEN, EASE_KEY, "Curve", "Linear")], EDIT_EASE_LABEL);
        expect(await easeAndCurveOf(page)).toEqual(["Linear", undefined]);
        await workspace.undoLast();
        expect(await easeAndCurveOf(page)).toEqual(["Curve", HOP_CURVE_VALUES]);
    });

    test("an ease edit that keeps Curve leaves the existing companion alone", async () => {
        const page = await curvePage();
        const {workspace, entity} = page;
        await workspace.setFields([change(entity, TWEEN, EASE_KEY, "Linear", "Curve")], EDIT_EASE_LABEL);
        await ask(page.harnessed, {op: "setField", entity, typeName: COMPANION, key: "curve", value: HOP_CURVE_VALUES.curve});

        await workspace.setFields([change(entity, TWEEN, EASE_KEY, "Curve", "Curve")], EDIT_EASE_LABEL);
        expect(await easeAndCurveOf(page)).toEqual(["Curve", HOP_CURVE_VALUES]);
    });

    test("removing a tween removes its curve companion in the same undo step, and undo brings both back", async () => {
        const page = await curvePage();
        const {workspace, entity} = page;
        await workspace.setFields([change(entity, TWEEN, EASE_KEY, "Linear", "Curve")], EDIT_EASE_LABEL);
        const depth = workspace.undo.depth;

        await workspace.removeComponent([entity], TWEEN);
        expect(await easeAndCurveOf(page)).toEqual([undefined, undefined]);
        expect(workspace.undo.depth).toBe(depth + 1);

        await workspace.undoLast();
        expect(await easeAndCurveOf(page)).toEqual(["Curve", LINEAR_CURVE_COMPANION_VALUES]);
    });

    test("resetting a tween to its default ease drops its curve companion with it", async () => {
        const page = await curvePage();
        const {workspace, entity} = page;
        await workspace.setFields([change(entity, TWEEN, EASE_KEY, "Linear", "Curve")], EDIT_EASE_LABEL);

        await workspace.resetComponent([entity], TWEEN);
        expect(await easeAndCurveOf(page)).toEqual(["Linear", undefined]);
        await workspace.undoLast();
        expect(await easeAndCurveOf(page)).toEqual(["Curve", LINEAR_CURVE_COMPANION_VALUES]);
    });

    test("loading unchanged schemas again does not announce them", async () => {
        const page = await curvePage();
        let announced = 0;
        page.workspace.on("schemas", () => announced++);
        await page.workspace.loadSchemas();
        expect(announced).toBe(0);
    });

    test("a companion's curve is an easeCurve asset field with editable inline keys", async () => {
        const page = await curvePage();
        const curve = page.workspace.schemas.get(COMPANION)?.fields.find(field => field.key === CURVE_KEY);
        expect(curve?.kind).toBe("asset");
        expect(curve?.kind === "asset" ? [curve.assetType, curve.editableStruct?.typeName] : []).toEqual([EASE_CURVE_ASSET_TYPE_NAME, "EaseCurve"]);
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
        const edited = files.text(HOP_PATH)!;
        expect(edited).toBe(curveFileTextWithKeys(HOP_FILE_TEXT, moved));
        expect(edited.includes("\n\t\"keys\"")).toBe(true);
        expect([workspace.undo.depth, workspace.undo.undoLabel]).toEqual([1, MOVE_KEY_LABEL]);

        await workspace.undoLast();
        expect(files.text(HOP_PATH)).toBe(HOP_FILE_TEXT);
        await workspace.redoLast();
        expect(files.text(HOP_PATH)).toBe(edited);
    });

    test("a file edit that changes nothing records nothing, and one that cannot apply writes nothing and reports it", async () => {
        const page = await curvePage();
        const {workspace, files} = page;
        expect(await workspace.editProjectFile(HOP_PATH, MOVE_KEY_LABEL, UNCHANGED_TEXT)).toBe(true);
        expect(await workspace.editProjectFile(BROKEN_PATH, MOVE_KEY_LABEL, text => curveFileTextWithKeys(text, EASE_IN, BROKEN_PATH))).toBe(false);
        expect([files.log.length, workspace.undo.depth, files.text(BROKEN_PATH)]).toEqual([0, 0, "{"]);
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
