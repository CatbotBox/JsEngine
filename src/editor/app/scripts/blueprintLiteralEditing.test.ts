import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import {Key} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {NOT_IN_TREE, UiFocus, UiRect, UiText, UiTextField, UiToggle, UiTreeIndex} from "@jsengine/engine/ui";
import {GRAPH_PATH, literalsText} from "../../model/blueprints/blueprintTestGraph";
import {EditorAppBlueprintLiterals} from "./blueprintComponents";
import {BlueprintViewTestWorld} from "./blueprintViewTestHarness";
import {isWithinEntity, isWithinMarked} from "./entityAncestry";

const BACKENDS: readonly RenderBackendKind[] = ["cells", "pixels"];
const EMPTY_SPOT_INSET = 3;
const ONE_STEP = 1;
const ZOOM_IN_STEPS = 1;
const UNSCALED = 1;

for (const backend of BACKENDS) {
    describe(`blueprint input values edited on their nodes in the ${backend} look`, () => {
        let app: BlueprintViewTestWorld;

        afterEach(() => app.dispose());

        async function opened(): Promise<BlueprintViewTestWorld> {
            app = new BlueprintViewTestWorld(new MemoryPlatform(), backend);
            await app.open(GRAPH_PATH, literalsText());
            return app;
        }

        function literalText(nodeId: string, pin: string): string {
            return app.component(app.literal(nodeId, pin), UiText).text;
        }

        function checkboxOf(host: Entity): Entity {
            const [toggle] = app.entitiesWith(entity => app.world.entityManager.hasComponent(entity, UiToggle) && isWithinEntity(app.world, entity, host));
            if (toggle === undefined) throw new Error("the boolean value shows no checkbox");
            return toggle;
        }

        function inlineFields(): Entity[] {
            return app.entitiesWith(entity => app.world.entityManager.hasComponent(entity, UiTextField) && isWithinMarked(app.world, entity, EditorAppBlueprintLiterals));
        }

        function inlineField(): Entity {
            const [field] = inlineFields();
            if (field === undefined) throw new Error("no value is being edited on its node");
            return field;
        }

        function screenRectOf(entity: Entity): {x: number, y: number, width: number, height: number} {
            const tree = app.world.resources.getOrCreate(UiTreeIndex), node = tree.indexOf(entity), rect = app.component(entity, UiRect);
            const scale = node === NOT_IN_TREE ? UNSCALED : tree.scaleOf(node);
            return {x: rect.x * scale, y: rect.y * scale, width: rect.width * scale, height: rect.height * scale};
        }

        async function clickValue(nodeId: string, pin: string): Promise<void> {
            const rect = screenRectOf(app.literal(nodeId, pin));
            await app.clickAt(rect.x + rect.width * HALF, rect.y + rect.height * HALF);
        }

        async function clickEmptyCanvas(): Promise<void> {
            const box = app.project.blueprints.placement.box!;
            await app.clickAt(box.right - EMPTY_SPOT_INSET, box.bottom - EMPTY_SPOT_INSET);
        }

        async function type(text: string): Promise<void> {
            await app.frame({type: "text", text});
        }

        function valuesOf(nodeId: string): unknown {
            return app.canvas.editor.document!.nodes.find(node => node.id === nodeId)!.values;
        }

        test("clicking a value opens a focused text field on its node holding it, and Enter commits the typed value as one undo step", async () => {
            await opened();
            const before = app.canvas.editor.undo.depth;
            await clickValue("add", "b");
            const field = inlineField();
            expect([app.component(field, UiTextField).text, app.world.resources.getOrCreate(UiFocus).focused === field, app.canvas.editor.selection.nodes]).toEqual(["0", true, ["add"]]);
            await type("9");
            await app.press(Key.Enter);
            await app.settled();
            expect([valuesOf("add"), app.canvas.editor.undo.depth - before, inlineFields(), literalText("add", "b")]).toEqual([{a: 2, b: 9}, ONE_STEP, [], "9"]);
        });

        test("clicking elsewhere commits, Escape drops the typed text, and Backspace edits the text instead of deleting the node", async () => {
            await opened();
            await clickValue("add", "a");
            await type("5");
            await clickEmptyCanvas();
            expect([valuesOf("add"), inlineFields()]).toEqual([{a: 5}, []]);
            await clickValue("add", "a");
            await type("71");
            await app.press(Key.Backspace);
            await app.press(Key.Escape);
            await app.settled();
            expect([valuesOf("add"), inlineFields(), app.canvas.editor.document!.nodes.some(node => node.id === "add")]).toEqual([{a: 5}, [], true]);
            expect(app.world.resources.getOrCreate(UiFocus).focused).toBe(app.project.blueprints.placement.canvas);
        });

        test("text that does not fit the pin's type warns and keeps the old value", async () => {
            await opened();
            await clickValue("add", "b");
            await type("nine");
            await app.press(Key.Enter);
            await app.settled();
            expect([valuesOf("add"), app.project.workspace!.status?.level, literalText("add", "b")]).toEqual([{a: 2}, "warn", "0"]);
        });

        test("unset vector, text and whole-number inputs show their defaults and take typed values", async () => {
            await opened();
            expect([literalText("draw", "at"), literalText("draw", "label"), literalText("draw", "times")]).toEqual(["(0, 0)", "\"\"", "0"]);
            await clickValue("draw", "at");
            expect(app.component(inlineField(), UiTextField).text).toBe("0, 0");
            await type("3, 4");
            await app.press(Key.Enter);
            await app.settled();
            await clickValue("draw", "label");
            await type("hi");
            await app.press(Key.Tab);
            await app.settled();
            expect(valuesOf("draw")).toEqual({at: [3, 4], label: "hi"});
        });

        test("a boolean input shows a checkbox that a click toggles at once, one undo step per click", async () => {
            await opened();
            const before = app.canvas.editor.undo.depth;
            const checkbox = (): UiToggle => app.component(checkboxOf(app.literal("draw", "visible")), UiToggle);
            expect(checkbox().on).toBe(false);
            await clickValue("draw", "visible");
            expect([valuesOf("draw"), checkbox().on, inlineFields(), app.canvas.editor.undo.depth - before]).toEqual([{visible: true}, true, [], ONE_STEP]);
        });

        test("a value clicked while zoomed in opens its field over the value's row and commits", async () => {
            await opened();
            app.canvas.zoom.step(ZOOM_IN_STEPS);
            await app.settled();
            const row = screenRectOf(app.literal("add", "b"));
            await clickValue("add", "b");
            const field = screenRectOf(inlineField());
            expect([field.y < row.y + row.height, field.y + field.height > row.y, field.x < row.x + row.width]).toEqual([true, true, true]);
            await type("4");
            await app.press(Key.Enter);
            await app.settled();
            expect(valuesOf("add")).toEqual({a: 2, b: 4});
        });
    });
}
