import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {EASE_CURVE_ASSET_TYPE_NAME, EASE_CURVE_FILE_FORMAT, EASE_CURVE_FILE_VERSION} from "@jsengine/engine/animation";
import type {EaseCurveKey} from "@jsengine/engine/animation";
import type {Entity} from "@jsengine/engine/core";
import {Key} from "@jsengine/engine/input";
import type {SceneJsonValue} from "@jsengine/engine/scene";
import {UiInteractable} from "@jsengine/engine/ui";
import {CURVE_PRESETS, UiCurveGraph} from "@jsengine/engine/ui/curve";
import {inlineCurveValue} from "../../model/curveEditing";
import {LINEAR_CURVE_VALUE} from "../../model/tweenCurveCompanions";
import {EDIT_CURVE_FILE_TEXT, MAKE_CURVE_INLINE_TEXT, MIXED_CURVES_TEXT, NEW_CURVE_TEXT} from "./curveDrawer";
import {dragCurveKey} from "./curveGraphTestInput";
import {schema} from "./inspectorFixtures";
import {InspectorTestWorld} from "./inspectorTestHarness";

const HOP = "Hop";
const HOP_PATH = "curves/hop.curve.json";
const BROKEN_PATH = "curves/broken.curve.json";
const GRAPH_NAME = "Hop.curve/curveGraph";
const LAST_LINEAR_KEY = 1;
const HOP_KEYS: readonly EaseCurveKey[] = [{time: 0, value: 0, inTangent: 0, outTangent: 4}, {time: 1, value: 1, inTangent: 0, outTangent: 0}];
const [LINEAR, EASE_IN] = CURVE_PRESETS;

describe("a curve field in the Inspector", () => {
    let inspector: InspectorTestWorld;
    let hopper: Entity;

    beforeEach(() => {
        inspector = new InspectorTestWorld(new MemoryPlatform());
        inspector.editorWorld.schemas.push(schema(HOP, [{key: "curve", kind: "asset", assetType: EASE_CURVE_ASSET_TYPE_NAME}]));
        inspector.editorWorld.assetTypes.push({name: EASE_CURVE_ASSET_TYPE_NAME, fileSuffixes: [".curve.json"], builtInPaths: [], dataAsset: false});
        inspector.files.texts.set(HOP_PATH, JSON.stringify({format: EASE_CURVE_FILE_FORMAT, version: EASE_CURVE_FILE_VERSION, keys: HOP_KEYS}));
        inspector.files.texts.set(BROKEN_PATH, "{");
    });

    afterEach(() => inspector.dispose());

    async function show(...curves: readonly SceneJsonValue[]): Promise<void> {
        const entities = curves.map((curve, index) => inspector.editorWorld.addInspected(`hopper${index}`, [{typeName: HOP, fields: {curve}}]));
        hopper = entities[0];
        await inspector.open();
        await inspector.select(...entities);
    }

    const stored = (): SceneJsonValue | undefined => inspector.editorWorld.fieldOf(hopper, HOP, "curve");
    const graph = (): Entity => inspector.entityNamed(GRAPH_NAME);
    const shownKeys = (): readonly EaseCurveKey[] | undefined => inspector.component(graph(), UiCurveGraph).curve?.keys;
    const graphShown = (): boolean => inspector.world.entityManager.isEnabled(graph());
    const button = (part: string): Entity => inspector.entityNamed(`Hop.curve/${part}`);

    test("an empty field offers New Curve, which stores a linear curve and shows its graph and presets", async () => {
        await show(null);
        expect([graphShown(), inspector.shownTexts().includes(LINEAR.name)]).toEqual([false, false]);
        await inspector.click(button("newCurve"));
        expect([stored(), graphShown(), shownKeys()]).toEqual([LINEAR_CURVE_VALUE, true, LINEAR.keys]);
        expect([inspector.shownTexts().includes(LINEAR.name), inspector.shownTexts().includes(NEW_CURVE_TEXT)]).toEqual([true, false]);
    });

    test("dragging a key stores every move and is one undo step; a preset and a key press are steps of their own", async () => {
        await show(LINEAR_CURVE_VALUE);
        await dragCurveKey(inspector, graph(), LAST_LINEAR_KEY, 0, 4);
        const dragged = stored();
        expect(shownKeys()![LAST_LINEAR_KEY].value).toBeLessThan(1);
        expect(dragged).toEqual(inlineCurveValue(shownKeys()!));
        await inspector.click(button(`curvePreset${EASE_IN.name}`));
        expect(stored()).toEqual(inlineCurveValue(EASE_IN.keys));
        await inspector.focus(graph());
        await inspector.press(Key.Insert);
        expect(shownKeys()!.length).toBe(EASE_IN.keys.length + 1);
        for (const expected of [inlineCurveValue(EASE_IN.keys), dragged, LINEAR_CURVE_VALUE]) {
            await inspector.workspace.undoLast();
            await inspector.settle();
            expect([stored(), inlineCurveValue(shownKeys()!)]).toEqual([expected, expected]);
        }
        expect(inspector.workspace.undo.canUndo).toBe(false);
    });

    test("a curve file is drawn read-only, in a graph that stays in place while the file is read, and can be copied into the field", async () => {
        let finishReading = (): void => undefined;
        const reading = new Promise<void>(resolve => finishReading = resolve), readText = inspector.files.readText.bind(inspector.files);
        inspector.files.readText = async path => {
            if (path === HOP_PATH) await reading;
            return readText(path);
        };
        await show({path: HOP_PATH});
        expect([graphShown(), shownKeys()]).toEqual([true, undefined]);
        finishReading();
        await inspector.settle();
        expect([shownKeys(), inspector.component(graph(), UiInteractable).disabled, inspector.shownTexts().includes(EDIT_CURVE_FILE_TEXT)]).toEqual([HOP_KEYS, true, true]);
        await inspector.click(button("makeCurveInline"));
        expect([stored(), inspector.component(graph(), UiInteractable).disabled, inspector.shownTexts().includes(MAKE_CURVE_INLINE_TEXT)]).toEqual([inlineCurveValue(HOP_KEYS), false, false]);
    });

    test("choosing a dropdown value rebuilds the Inspector at once when it adds a component, though the dropdown keeps the focus", async () => {
        const tween = "TweenHop", companion = "TweenHopCurve";
        inspector.editorWorld.schemas.push(schema(tween, [{key: "ease", kind: "enum", enumNames: ["Linear", "Curve"]}]), schema(companion, [{key: "curve", kind: "asset", assetType: EASE_CURVE_ASSET_TYPE_NAME}]));
        hopper = inspector.editorWorld.addInspected("hopper", [{typeName: tween, fields: {ease: "Linear"}}]);
        await inspector.open();
        await inspector.select(hopper);
        await inspector.focus(inspector.widget(tween, "ease"));
        for (const key of [Key.Enter, Key.End, Key.Enter]) await inspector.press(key);
        await inspector.settle();
        expect([inspector.editorWorld.fieldOf(hopper, tween, "ease"), inspector.component(inspector.entityNamed("TweenHopCurve.curve/curveGraph"), UiCurveGraph).curve?.keys]).toEqual(["Curve", LINEAR.keys]);
    });

    test("different curves, a broken file and a value that is no curve say so instead of drawing a graph", async () => {
        await show(LINEAR_CURVE_VALUE, inlineCurveValue(HOP_KEYS));
        expect([graphShown(), inspector.shownTexts().includes(MIXED_CURVES_TEXT)]).toEqual([false, true]);
        const undrawable: readonly SceneJsonValue[] = [{path: BROKEN_PATH}, {keys: "none"}];
        for (const curve of undrawable) {
            inspector.editorWorld.setFieldOf(hopper, HOP, "curve", curve);
            await inspector.select(hopper);
            await inspector.refreshFromWorld();
            await inspector.settle();
            expect([graphShown(), inspector.shownTexts().some(text => text.includes("curve"))]).toEqual([false, true]);
        }
    });
});
