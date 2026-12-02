import {describe, expect, test} from "../../engine/testing/harness";
import type {EaseCurveKey} from "../../engine/animation/easeCurve";
import {EASE_CURVE_FILE_FORMAT, EASE_CURVE_FILE_VERSION} from "../../engine/animation/easeCurveFile";
import type {SceneJsonValue} from "../../engine/scene";
import type {EditorFieldValue} from "../editorProtocol";
import {CURVE_ACTION_HOOK, CURVE_EDITOR_HOOK, CURVE_PRESET_HOOK} from "../project/editorUiHooks";
import type {CurveAction} from "../project/editorUiHooks";
import {curveGraphGeometry, curvePreset, EASE_IN_PRESET_NAME, inlineCurveValue, keyPointPx, LINEAR_PRESET_NAME, readCurveFieldValue} from "../model/curveEditing";
import {CANVAS_HEIGHT_PX, CANVAS_WIDTH_PX, dispatch, elementOfClass, elementWith, fakeDocument} from "./curveEditorTestHarness";
import type {FakeElement} from "./curveEditorTestHarness";
import {CurveFieldView, LOADING_CURVE_TEXT, MIXED_CURVES_TEXT} from "./curveFieldView";
import type {FieldEditorServices} from "./fieldEditorBase";
import {LINEAR_CURVE_VALUE} from "../model/tweenCurveCompanions";

const FIELD_LABEL = "TweenSpriteTintCurve.curve";
const HOP_PATH = "curves/hop.curve.json";
const BROKEN_PATH = "curves/broken.curve.json";
const POINTER_ID = 1;
const DRAG_DOWN_PX = 30;
const DRAG_STEPS = 3;
const SETTLE_TURNS = 5;
const NOT_FOCUSABLE = -1;
const FOCUSABLE = 0;
const EDITABLE_FIELD = false;
const READ_ONLY_FIELD = true;
const HOP_KEYS: readonly EaseCurveKey[] = [
    {time: 0, value: 0, inTangent: 0, outTangent: 4},
    {time: 0.5, value: 1.2, inTangent: 0, outTangent: 0},
    {time: 1, value: 1, inTangent: 0, outTangent: 0},
];
const FILES: ReadonlyMap<string, string> = new Map([
    [HOP_PATH, JSON.stringify({format: EASE_CURVE_FILE_FORMAT, version: EASE_CURVE_FILE_VERSION, keys: HOP_KEYS})],
    [BROKEN_PATH, "{"],
]);

function presetKeys(name: string): readonly EaseCurveKey[] {
    return curvePreset(name)!.keys;
}

async function settle(): Promise<void> {
    for (let turn = 0; turn < SETTLE_TURNS; turn++) await new Promise(resolve => setTimeout(resolve, 0));
}

class FieldFixture {
    public readonly log: string[] = [];
    public readonly commits: SceneJsonValue[] = [];
    public readonly opened: string[] = [];
    public readonly invalid: string[] = [];
    public readonly view: CurveFieldView;
    public readonly elements: FakeElement[];
    private readonly gestureNames = new Map<string, string>();

    public constructor(readOnly = EDITABLE_FIELD) {
        const {document, elements} = fakeDocument();
        this.elements = elements;
        const services = {
            isReadOnly: () => readOnly,
            readProjectText: async (path: string) => {
                const text = FILES.get(path);
                if (text === undefined) throw new Error(`no file ${path}`);
                return text;
            },
            openProjectFile: (path: string) => void this.opened.push(path),
            reportInvalid: (message: string) => void this.invalid.push(message),
        } as unknown as FieldEditorServices;
        this.view = new CurveFieldView(document, {
            fieldLabel: FIELD_LABEL,
            services,
            commit: async (value, coalesceKey) => {
                this.commits.push(value);
                this.log.push(`commit ${this.gestureName(coalesceKey)}`);
            },
            endGesture: coalesceKey => void this.log.push(`end ${this.gestureName(coalesceKey)}`),
        });
    }

    public get canvas(): FakeElement {
        return this.elements.find(element => element.tagName === "canvas")!;
    }

    public classed(className: string): FakeElement {
        return elementOfClass(this.elements, className)!;
    }

    public action(action: CurveAction): FakeElement {
        return elementWith(this.elements, CURVE_ACTION_HOOK, action)!;
    }

    public shownActions(): CurveAction[] {
        return (["newCurve", "editFile", "makeInline"] as const).filter(action => !this.action(action).hidden);
    }

    public dragDown(keys: readonly EaseCurveKey[], index: number): void {
        const start = keyPointPx(curveGraphGeometry(keys, CANVAS_WIDTH_PX, CANVAS_HEIGHT_PX), keys[index]);
        dispatch(this.canvas, "pointerdown", {pointerId: POINTER_ID, clientX: start.xPx, clientY: start.yPx});
        for (let step = 1; step <= DRAG_STEPS; step++) dispatch(this.canvas, "pointermove", {pointerId: POINTER_ID, clientX: start.xPx, clientY: start.yPx + DRAG_DOWN_PX * step / DRAG_STEPS});
        dispatch(this.canvas, "pointerup", {pointerId: POINTER_ID, clientX: start.xPx, clientY: start.yPx + DRAG_DOWN_PX});
    }

    private gestureName(coalesceKey: string | undefined): string {
        if (coalesceKey === undefined) return "alone";
        let name = this.gestureNames.get(coalesceKey);
        if (name === undefined) this.gestureNames.set(coalesceKey, name = `gesture ${this.gestureNames.size + 1}`);
        return name;
    }
}

function show(fixture: FieldFixture, ...values: EditorFieldValue[]): void {
    fixture.view.show(values);
}

describe("curve field view", () => {
    test("it is marked as the field's curve editor, and an empty curve offers only New Curve, which stores the linear curve as one edit", async () => {
        const fixture = new FieldFixture();
        expect(fixture.elements[0].attributes.get(CURVE_EDITOR_HOOK)).toBe("field");
        show(fixture, null);
        expect(fixture.shownActions()).toEqual(["newCurve"]);
        expect(fixture.classed("curve-graph").hidden).toBe(true);
        dispatch(fixture.action("newCurve"), "click");
        await settle();
        expect(fixture.commits).toEqual([LINEAR_CURVE_VALUE]);
        expect(fixture.log).toEqual(["commit alone"]);
    });

    test("an inline curve is editable: a drag commits as one gesture that ends after its last commit, and a preset is one more edit", async () => {
        const fixture = new FieldFixture();
        const linear = presetKeys(LINEAR_PRESET_NAME);
        show(fixture, inlineCurveValue(linear));
        expect([fixture.classed("curve-graph").hidden, fixture.canvas.tabIndex, fixture.shownActions()]).toEqual([false, FOCUSABLE, []]);
        fixture.dragDown(linear, 1);
        await settle();
        expect(fixture.log.length).toBeGreaterThan(1);
        expect(fixture.log[fixture.log.length - 1]).toBe("end gesture 1");
        expect(fixture.log.slice(0, -1).every(entry => entry === "commit gesture 1")).toBe(true);
        const dragged = readCurveFieldValue(fixture.commits[fixture.commits.length - 1]);
        const draggedKeys = dragged.kind === "inline" ? dragged.keys : [];
        expect(draggedKeys[1]?.time).toBe(1);
        expect(draggedKeys[1]?.value).toBeLessThan(1);

        dispatch(elementWith(fixture.elements, CURVE_PRESET_HOOK, EASE_IN_PRESET_NAME)!, "click");
        await settle();
        expect(fixture.log[fixture.log.length - 1]).toBe("commit alone");
        expect(fixture.commits[fixture.commits.length - 1]).toEqual(inlineCurveValue(presetKeys(EASE_IN_PRESET_NAME)));
    });

    test("a curve file is drawn read-only once loaded; Edit Curve File opens it and Make Inline copies its keys as one edit", async () => {
        const fixture = new FieldFixture();
        show(fixture, {path: HOP_PATH});
        expect(fixture.classed("curve-message").textContent).toBe(LOADING_CURVE_TEXT);
        await settle();
        expect([fixture.classed("curve-graph").hidden, fixture.classed("curve-presets").hidden, fixture.canvas.tabIndex]).toEqual([false, true, NOT_FOCUSABLE]);
        expect(fixture.shownActions()).toEqual(["editFile", "makeInline"]);
        dispatch(fixture.action("editFile"), "click");
        expect(fixture.opened).toEqual([HOP_PATH]);
        dispatch(fixture.action("makeInline"), "click");
        await settle();
        expect(fixture.commits).toEqual([inlineCurveValue(HOP_KEYS)]);
        expect(fixture.log).toEqual(["commit alone"]);
    });

    test("a file that does not parse, a mixed selection and a read-only field say so instead of editing", async () => {
        const broken = new FieldFixture();
        show(broken, {path: BROKEN_PATH});
        await settle();
        expect(broken.classed("curve-graph").hidden).toBe(true);
        expect(broken.classed("curve-message").textContent?.includes("not valid JSON")).toBe(true);
        dispatch(broken.action("makeInline"), "click");
        await settle();
        expect([broken.commits.length, broken.invalid.length]).toEqual([0, 1]);

        const mixed = new FieldFixture();
        show(mixed, inlineCurveValue(presetKeys(LINEAR_PRESET_NAME)), inlineCurveValue(HOP_KEYS));
        expect([mixed.classed("curve-graph").hidden, mixed.classed("curve-message").textContent]).toEqual([true, MIXED_CURVES_TEXT]);

        const readOnly = new FieldFixture(READ_ONLY_FIELD);
        const linear = presetKeys(LINEAR_PRESET_NAME);
        show(readOnly, inlineCurveValue(linear));
        expect([readOnly.classed("curve-presets").hidden, readOnly.canvas.tabIndex]).toEqual([true, NOT_FOCUSABLE]);
        readOnly.dragDown(linear, 1);
        await settle();
        expect(readOnly.commits).toEqual([]);
    });
});
