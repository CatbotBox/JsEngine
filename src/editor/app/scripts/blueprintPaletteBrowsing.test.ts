import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {EntityQuery, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {UiListRow, UiListSelection, UiPicker, UiPickerList, UiPickerState, UiRect, UiTextField} from "@jsengine/engine/ui";
import type {BlueprintPaletteEntry, BlueprintPoint} from "../../model/blueprints";
import {GRAPH_PATH, sampleText, TEST_PALETTE} from "../../model/blueprints/blueprintTestGraph";
import {BlueprintViewTestWorld} from "./blueprintViewTestHarness";

const BACKENDS: readonly RenderBackendKind[] = ["cells", "pixels"];
const EMPTY_SPOT_INSET = 3;
const NUMBER_OUT = [{name: "value", direction: "out" as const, type: "number"}];

function fieldEntry(kind: string, component: string, field: string): BlueprintPaletteEntry {
    return {title: `${kind} ${component}.${field}`, category: "Fields", type: "field.get", values: {field: `${component}.${field}`}, pins: NUMBER_OUT, path: ["Fields", kind, component, field]};
}

const FIELD_PALETTE: readonly BlueprintPaletteEntry[] = [
    ...TEST_PALETTE,
    fieldEntry("Get Field", "Mover", "speed"), fieldEntry("Get Field", "Mover", "turn"), fieldEntry("Get Field", "Position", "x"), fieldEntry("Set Field", "Mover", "speed"),
];

for (const backend of BACKENDS) {
    describe(`browsing the blueprint palette in the ${backend} look`, () => {
        let app: BlueprintViewTestWorld;

        afterEach(() => app.dispose());

        function palette(): Entity {
            return app.entity("blueprintPalette");
        }

        function listOf(): Entity {
            return app.component(palette(), UiPickerState).list;
        }

        function shownRows(): string[] {
            const items = app.component(palette(), UiPicker).items;
            return app.component(listOf(), UiPickerList).filtered.map(item => items[item].label);
        }

        function highlighted(): string {
            return shownRows()[app.component(listOf(), UiListSelection).cursor];
        }

        async function openPalette(): Promise<void> {
            const size = app.project.blueprints.placement.size, box = app.project.blueprints.placement.box!;
            const at: BlueprintPoint = {x: box.left + size.width - EMPTY_SPOT_INSET, y: box.top + size.height - EMPTY_SPOT_INSET};
            await app.frame({type: "pointerMove", ...at, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Right, ...at, ...NO_MODIFIERS});
            await app.frame({type: "pointerUp", button: PointerButton.Right, ...at, ...NO_MODIFIERS});
        }

        async function pressUntilHighlighted(label: string): Promise<void> {
            for (let tries = 0; tries < shownRows().length; tries++) {
                if (highlighted() === label) return;
                await app.press(Key.Down);
            }
            throw new Error(`the palette shows no ${label}`);
        }

        function rowShowing(label: string): Entity {
            const index = shownRows().indexOf(label);
            let found: Entity | undefined;
            new EntityQuery(app.world, [UiListRow, UiRect]).stream({read: {row: UiListRow}}, {includeEntity: true}).forEach(({entity, row}) => {
                if (row.list === listOf() && row.index === index && app.world.entityManager.isEnabled(entity)) found = entity;
            });
            if (found === undefined) throw new Error(`no row shows ${label}`);
            return found;
        }

        async function opened(): Promise<void> {
            app = new BlueprintViewTestWorld(new MemoryPlatform(), backend);
            app.palette = FIELD_PALETTE;
            await app.open(GRAPH_PATH, sampleText());
            await openPalette();
        }

        test("the palette opens on its categories; a kind opens its components and a component its fields, Backspace and the back row go up, and a field adds its node", async () => {
            await opened();
            expect(shownRows()).toEqual(["Events ▸", "Debug ▸", "Math ▸", "Entities ▸", "Variables ▸", "Fields ▸"]);
            await pressUntilHighlighted("Fields ▸");
            await app.press(Key.Enter);
            expect([shownRows(), highlighted()]).toEqual([["‹ Fields", "Get Field ▸", "Set Field ▸"], "Get Field ▸"]);
            await app.press(Key.Right);
            expect([shownRows(), highlighted()]).toEqual([["‹ Fields › Get Field", "Mover ▸", "Position ▸"], "Mover ▸"]);
            await app.press(Key.Enter);
            expect(shownRows()).toEqual(["‹ Fields › Get Field › Mover", "speed", "turn"]);
            await app.press(Key.Backspace);
            expect([shownRows(), highlighted()]).toEqual([["‹ Fields › Get Field", "Mover ▸", "Position ▸"], "Mover ▸"]);
            await app.click(rowShowing("‹ Fields › Get Field"));
            expect([shownRows(), highlighted(), app.component(palette(), UiPickerState).popup !== NULL_ENTITY]).toEqual([["‹ Fields", "Get Field ▸", "Set Field ▸"], "Get Field ▸", true]);
            await app.click(rowShowing("Get Field ▸"));
            await app.click(rowShowing("Position ▸"));
            await app.press(Key.Down);
            await app.press(Key.Enter);
            await app.settled();
            expect(app.canvas.editor.document!.nodes.at(-1)?.values).toEqual({field: "Position.x"});
        });

        test("a query searches every entry flat with its category, and clearing it browses where the palette was", async () => {
            await opened();
            await pressUntilHighlighted("Fields ▸");
            await app.press(Key.Enter);
            await app.frame({type: "text", text: "speed"});
            expect(shownRows()).toEqual(["Get Field Mover.speed", "Set Field Mover.speed"]);
            app.component(app.component(palette(), UiPickerState).search, UiTextField).text = "";
            await app.frame();
            expect(shownRows()).toEqual(["‹ Fields", "Get Field ▸", "Set Field ▸"]);
            await app.press(Key.Left);
            await app.press(Key.Left);
            expect([shownRows().at(-1), highlighted()]).toEqual(["Fields ▸", "Fields ▸"]);
        });
    });
}
