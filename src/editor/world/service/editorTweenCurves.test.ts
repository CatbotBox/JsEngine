import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {TweenPosition} from "../../../engine/animation";
import {NULL_ENTITY} from "../../../engine/core";
import type {Entity} from "../../../engine/core";
import {Vec3} from "../../../engine/math/types/vec";
import type {SceneJsonValue} from "../../../engine/scene";
import {LocalPosition} from "../../../engine/translation/localPosition";
import type {EditorEntityDetails} from "../../editorProtocol";
import type {EditorSession} from "../../page/editorSession";
import {EditorWorkspace} from "../../page/editorWorkspace";
import {LINEAR_CURVE_COMPANION_VALUES} from "../../page/tweenCurveCompanions";
import {HOLDS_NO_ENTITIES} from "../../page/undoStack";
import type {FieldChange} from "../../page/undoStack";
import type {ProjectFileSystem} from "../../project/projectFileSystem";
import {ask, disposeEditorWorlds, editorWorld, fieldsOf} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const TWEEN = "TweenPosition";
const COMPANION = "TweenPositionCurve";
const EASE_KEY = "ease";
const DURATION_MS = 500;
const TARGET_X = 4;
const PROJECT_NAME = "Curves";
const NO_START_SCENE = null;
const EDIT_EASE_LABEL = "Edit TweenPosition.ease";
const HOP_CURVE_VALUES = {curve: {keys: [{time: 0, value: 0, inTangent: 0, outTangent: 2}, {time: 1, value: 0, inTangent: -2, outTangent: 0}]}};

interface CurvePage {
    readonly harnessed: Harnessed;
    readonly workspace: EditorWorkspace;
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
    const session: EditorSession = {
        client: harnessed.client,
        events: {onEvent: () => () => undefined},
        files: {} as ProjectFileSystem,
        project: {name: PROJECT_NAME, startScene: NO_START_SCENE},
    };
    const workspace = new EditorWorkspace(session, pageDocument());
    pages.push(workspace);
    await workspace.loadSchemas();
    return {harnessed, workspace, entity};
}

function easeChange(entity: Entity, before: SceneJsonValue, after: SceneJsonValue): FieldChange {
    return {entity, typeName: TWEEN, key: EASE_KEY, before, after, entityShape: HOLDS_NO_ENTITIES};
}

async function detailsOf(page: CurvePage): Promise<EditorEntityDetails> {
    return await ask(page.harnessed, {op: "getEntity", entity: page.entity});
}

async function easeAndCurveOf(page: CurvePage): Promise<[unknown, unknown]> {
    const details = await detailsOf(page);
    return [fieldsOf(details, TWEEN)?.[EASE_KEY], fieldsOf(details, COMPANION)];
}

describe("tween ease and curve companion editing", () => {
    test("picking the Curve ease adds a linear curve companion and any other ease removes it, each one undo step", async () => {
        const page = await curvePage();
        const {workspace, entity} = page;
        expect(await easeAndCurveOf(page)).toEqual(["Linear", undefined]);

        await workspace.setFields([easeChange(entity, "Linear", "Curve")], EDIT_EASE_LABEL);
        expect(await easeAndCurveOf(page)).toEqual(["Curve", LINEAR_CURVE_COMPANION_VALUES]);
        expect([workspace.undo.depth, workspace.undo.undoLabel]).toEqual([1, EDIT_EASE_LABEL]);

        await workspace.setFields([easeChange(entity, "Curve", "SineIn")], EDIT_EASE_LABEL);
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
        await workspace.setFields([easeChange(entity, "Linear", "Curve")], EDIT_EASE_LABEL);
        await ask(page.harnessed, {op: "setField", entity, typeName: COMPANION, key: "curve", value: HOP_CURVE_VALUES.curve});

        await workspace.setFields([easeChange(entity, "Curve", "Linear")], EDIT_EASE_LABEL);
        expect(await easeAndCurveOf(page)).toEqual(["Linear", undefined]);
        await workspace.undoLast();
        expect(await easeAndCurveOf(page)).toEqual(["Curve", HOP_CURVE_VALUES]);
    });

    test("an ease edit that keeps Curve leaves the existing companion alone", async () => {
        const page = await curvePage();
        const {workspace, entity} = page;
        await workspace.setFields([easeChange(entity, "Linear", "Curve")], EDIT_EASE_LABEL);
        await ask(page.harnessed, {op: "setField", entity, typeName: COMPANION, key: "curve", value: HOP_CURVE_VALUES.curve});

        await workspace.setFields([easeChange(entity, "Curve", "Curve")], EDIT_EASE_LABEL);
        expect(await easeAndCurveOf(page)).toEqual(["Curve", HOP_CURVE_VALUES]);
    });

    test("removing a tween removes its curve companion in the same undo step, and undo brings both back", async () => {
        const page = await curvePage();
        const {workspace, entity} = page;
        await workspace.setFields([easeChange(entity, "Linear", "Curve")], EDIT_EASE_LABEL);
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
        await workspace.setFields([easeChange(entity, "Linear", "Curve")], EDIT_EASE_LABEL);

        await workspace.resetComponent([entity], TWEEN);
        expect(await easeAndCurveOf(page)).toEqual(["Linear", undefined]);
        await workspace.undoLast();
        expect(await easeAndCurveOf(page)).toEqual(["Curve", LINEAR_CURVE_COMPANION_VALUES]);
    });
});

describe("schema loading", () => {
    test("loading unchanged schemas again does not announce them", async () => {
        const page = await curvePage();
        let announced = 0;
        page.workspace.on("schemas", () => announced++);
        await page.workspace.loadSchemas();
        expect(announced).toBe(0);
    });
});
