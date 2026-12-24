import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import type {SceneJsonValue} from "@jsengine/engine/scene";
import {Key} from "@jsengine/engine/input";
import {steppedNumber, UiButton, UiFoldout, UiNumberField, UiText, UiTextField} from "@jsengine/engine/ui";
import type {EditorFieldDescription} from "../../editorProtocol";
import type {FieldDrawer, FieldDrawerContext, FieldDrawerFactory} from "../../project/editorExtensions";
import {NO_FIELD_DRAWERS} from "../../model/fieldDrawerExtensions";
import {EditorAppFieldDrawers} from "./fieldDrawers";
import {schema} from "./inspectorFixtures";
import {InspectorTestWorld} from "./inspectorTestHarness";

interface Gradient {
    readonly from: string;
    readonly to: string;
}

const SKY = "Sky";
const GRADIENT = "Gradient";
const DAY: SceneJsonValue = {from: "blue", to: "white"};
const DAY_SWAPPED: SceneJsonValue = {from: "white", to: "blue"};
const NIGHT: SceneJsonValue = {from: "black", to: "blue"};
const NIGHT_SWAPPED: SceneJsonValue = {from: "blue", to: "black"};
const SAME_ENDS: SceneJsonValue = {from: "red", to: "red"};
const SAME_ENDS_PROBLEM = "both ends are the same";
const GRADIENT_STRUCT: EditorFieldDescription = {key: "gradient", kind: "struct", typeName: GRADIENT, fields: [{key: "from", kind: "string", nullable: false}, {key: "to", kind: "string", nullable: false}]};

const FRACTION = "Fraction";
const PERCENT = 100;
const FRACTION_NUMBER: EditorFieldDescription = {key: "cover", kind: "number", typeName: FRACTION};

function percentDrawer({world, spawn}: FieldDrawerContext): FieldDrawer {
    const control = spawn("percent", [Object.assign(new UiNumberField(), {max: PERCENT})]);
    const percent = (): UiNumberField => world.entityManager.getComponent<UiNumberField>(control, UiNumberField)!;
    let start: readonly number[] = [];
    return {
        controls: [control],
        dragIsOneUndoStep: true,
        show: values => {
            percent().value = Number(values[0]) * PERCENT;
            percent().mixed = values.some(value => value !== values[0]);
        },
        edited: (_control, event, values) => {
            if (event === "change") return {values: values.map(() => percent().value / PERCENT)};
            if (typeof event === "string") return undefined;
            if (event.begins) start = values.map(Number);
            return {values: start.map(value => steppedNumber(value * PERCENT, event.steps, percent()) / PERCENT)};
        },
    };
}

function gradientDrawer({world, spawn, spawnUnder}: FieldDrawerContext): FieldDrawer {
    const box = spawn("box", []);
    const shown = spawnUnder(box, "shown", [new UiText()]);
    const swap = spawnUnder(box, "swap", [new UiButton(), Object.assign(new UiText(), {text: "Swap"})]);
    return {
        controls: [swap],
        show: values => {
            world.entityManager.getComponent<UiText>(shown, UiText)!.text = (values as readonly Gradient[]).map(({from, to}) => `${from} to ${to}`).join(", ");
        },
        edited: (_control, event, values) => {
            if (event !== "click") return undefined;
            const gradients = values as readonly Gradient[];
            return gradients.some(({from, to}) => from === to) ? {problem: SAME_ENDS_PROBLEM} : {values: gradients.map(({from, to}) => ({from: to, to: from}))};
        },
    };
}

describe("a field whose type has a drawer from the project's editor extensions", () => {
    let inspector: InspectorTestWorld;
    let sky: Entity;

    beforeEach(() => {
        inspector = new InspectorTestWorld(new MemoryPlatform());
    });

    afterEach(() => inspector.dispose());

    async function show(field: EditorFieldDescription, factory: FieldDrawerFactory, values: readonly SceneJsonValue[]): Promise<void> {
        inspector.world.resources.getOrCreate(EditorAppFieldDrawers).factories = new Map([[GRADIENT, factory], [FRACTION, factory]]);
        inspector.editorWorld.schemas.push(schema(SKY, [field]));
        const entities = values.map((value, index) => inspector.editorWorld.addInspected(`sky${index}`, [{typeName: SKY, fields: {[field.key]: value}}]));
        sky = entities[0];
        await inspector.open();
        await inspector.select(...entities);
    }

    const stored = (key: string): SceneJsonValue | undefined => inspector.editorWorld.fieldOf(sky, SKY, key);
    const shows = (text: string): boolean => inspector.shownTexts().includes(text);
    const errors = (): string[] => inspector.workspace.consoleLog.entries.filter(entry => entry.level === "error").map(entry => entry.text);

    async function click(key: string): Promise<void> {
        await inspector.click(inspector.widget(SKY, key));
        await inspector.settle();
    }

    test("is drawn with the extension's controls beside its label, and an edit is one undo step for every selected entity", async () => {
        await show(GRADIENT_STRUCT, gradientDrawer, [DAY, NIGHT]);
        expect([shows("blue to white, black to blue"), shows("from"), inspector.world.entityManager.hasComponent(inspector.widget(SKY, "gradient"), UiFoldout)]).toEqual([true, false, false]);
        await click("gradient");
        expect(inspector.workspace.selection.map(entity => inspector.editorWorld.fieldOf(entity, SKY, "gradient"))).toEqual([DAY_SWAPPED, NIGHT_SWAPPED]);
        expect(shows("white to blue, blue to black")).toBe(true);
        await inspector.workspace.undoLast();
        await inspector.settle();
        expect([stored("gradient"), shows("blue to white, black to blue")]).toEqual([DAY, true]);
    });

    test("changes between the editor's own controls and the extension's as soon as the drawers change, without a new selection", async () => {
        await show(GRADIENT_STRUCT, gradientDrawer, [DAY]);
        const drawers = inspector.world.resources.getOrCreate(EditorAppFieldDrawers), factories = drawers.factories;
        for (const [shown, expected] of [[NO_FIELD_DRAWERS, false], [factories, true]] as const) {
            drawers.factories = shown;
            await inspector.settle();
            expect([shows("blue to white"), shows("from")]).toEqual([expected, !expected]);
        }
    });

    test("is drawn the same way for each item of a list", async () => {
        const gradients: EditorFieldDescription = {key: "gradients", kind: "list", element: {kind: "custom", typeName: GRADIENT}, elementDefault: DAY};
        await show(gradients, gradientDrawer, [[DAY, NIGHT]]);
        const swaps = inspector.binding(SKY, "gradients").drawer.widgets.filter(widget => inspector.world.entityManager.hasComponent(widget, UiButton) && inspector.component(widget, UiText).text === "Swap");
        expect(swaps.length).toBe(2);
        await inspector.click(swaps[1]);
        await inspector.settle();
        expect(stored("gradients")).toEqual([DAY, NIGHT_SWAPPED]);
    });

    test("a problem the drawer names is reported and nothing is stored", async () => {
        await show(GRADIENT_STRUCT, gradientDrawer, [SAME_ENDS]);
        await click("gradient");
        expect([stored("gradient"), inspector.workspace.consoleLog.entries.some(entry => entry.text.includes(SAME_ENDS_PROBLEM))]).toEqual([SAME_ENDS, true]);
    });

    test("a drawer that fails to start is reported and the field keeps the editor's own controls", async () => {
        await show({key: "gradient", kind: "custom", typeName: GRADIENT}, context => {
            context.spawn("half", [Object.assign(new UiText(), {text: "half built"})]);
            throw new Error("no palette");
        }, [DAY]);
        expect([inspector.world.entityManager.hasComponent(inspector.widget(SKY, "gradient"), UiTextField), shows("half built")]).toEqual([true, false]);
        expect(errors()).toEqual([`The field drawer for "${GRADIENT}" failed on ${SKY}.gradient: no palette`]);
    });

    test("a drawer that fails while it shows or edits a value is reported once and stores nothing", async () => {
        await show(GRADIENT_STRUCT, context => ({
            ...gradientDrawer(context),
            show: () => {
                throw new Error("cannot show");
            },
            edited: () => ({values: []}),
        }), [DAY]);
        await inspector.refreshFromWorld();
        await click("gradient");
        await click("gradient");
        const prefix = `The field drawer for "${GRADIENT}" failed on ${SKY}.gradient:`;
        expect([stored("gradient"), errors()]).toEqual([DAY, [`${prefix} cannot show`, `${prefix} edited() returned 0 values for 1 selected`]]);
    });

    test("a number type's drawer is told of a typed value, and of steps while the selected values differ", async () => {
        await show(FRACTION_NUMBER, percentDrawer, [0.25, 0.5]);
        const covers = (): unknown[] => inspector.workspace.selection.map(entity => inspector.editorWorld.fieldOf(entity, SKY, "cover"));
        const percent = inspector.widget(SKY, "cover");
        await inspector.focus(percent);
        await inspector.press(Key.Up);
        expect(covers()).toEqual([0.26, 0.51]);
        await inspector.typeAndSubmit(percent, "75");
        expect(covers()).toEqual([0.75, 0.75]);
    });
});
