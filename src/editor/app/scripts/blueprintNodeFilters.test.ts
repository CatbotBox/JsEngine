import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {EntityQuery} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {UiPicker, UiRect, UiText} from "@jsengine/engine/ui";
import type {BlueprintPaletteEntry} from "../../model/blueprints";
import {GRAPH_PATH, queryText, TEST_PALETTE, TEST_PINS} from "../../model/blueprints/blueprintTestGraph";
import {ADD_LISTED_KEY, SECTION_ADD_TEXT} from "./blueprintDetailsSections";
import {nodeBoxesOf} from "./blueprintNodeBoxes";
import {NO_FILTER_COMPONENTS_TEXT, nodeFlagsTypeName, nodeListTypeName} from "./blueprintNodeFilterDetails";
import {BlueprintViewTestWorld} from "./blueprintViewTestHarness";
import {EditorAppFieldForms} from "./fieldForms";

const BACKENDS: readonly RenderBackendKind[] = ["cells", "pixels"];
const FIRST_WIDGET = 0;
const QUERY_PALETTE: readonly BlueprintPaletteEntry[] = [
    ...TEST_PALETTE,
    ...["Health", "LocalPosition", "Velocity"].map(name => ({title: `Count With ${name}`, category: "Queries", type: "query.count", values: {with: [name]}, pins: TEST_PINS["query.count"]})),
];

for (const backend of BACKENDS) {
    describe(`blueprint query filters edited in the Inspector in the ${backend} look`, () => {
        let app: BlueprintViewTestWorld;

        afterEach(() => app.dispose());

        function fieldWidget(typeName: string, key: string): Entity {
            const forms = [...app.world.resources.getOrCreate(EditorAppFieldForms).forms];
            const binding = forms.map(form => form.bindingOf(typeName, key)).find(found => found !== undefined);
            if (binding === undefined) throw new Error(`the Inspector shows no ${typeName}.${key}`);
            return binding.drawer.widgets[FIRST_WIDGET];
        }

        function named(name: string): Entity {
            let found: Entity | undefined;
            new EntityQuery(app.world, [UiRect]).stream({}, {includeEntity: true, includeDisabled: true}).forEach(({entity}) => {
                if (app.world.entityManager.nameOf(entity) === name) found = entity;
            });
            if (found === undefined) throw new Error(`no entity named ${name}`);
            return found;
        }

        async function selectNode(nodeId: string): Promise<void> {
            const box = nodeBoxesOf(app.canvas.editor.layout!, app.canvas.view, app.project.blueprints.look.placementStep).get(nodeId)!, canvas = app.project.blueprints.placement.box!;
            const x = canvas.left + box.left + box.width * HALF, y = canvas.top + box.top + box.header * HALF;
            await app.frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
            await app.frame({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
            await app.settled();
        }

        async function pick(typeName: string, query: string): Promise<void> {
            await app.pickFrom(fieldWidget(typeName, ADD_LISTED_KEY), query);
            await app.settled();
        }

        test("With and Without add the palette's components not listed yet and remove a listed one, and Includes disabled entities toggles, one undo step each", async () => {
            app = new BlueprintViewTestWorld(new MemoryPlatform(), backend);
            app.palette = QUERY_PALETTE;
            await app.open(GRAPH_PATH, queryText());
            await selectNode("counted");
            await pick(nodeListTypeName("counted", "without"), "Velocity");
            const withPicker = fieldWidget(nodeListTypeName("counted", "with"), ADD_LISTED_KEY);
            await app.click(withPicker);
            await app.settle();
            expect(app.component(withPicker, UiPicker).items.map(item => item.label)).toEqual(["LocalPosition"]);
            await app.press(Key.Escape);
            await pick(nodeListTypeName("counted", "with"), "Local");
            await app.click(fieldWidget(nodeFlagsTypeName("counted"), "includeDisabled"));
            await app.settled();
            await app.click(named(`${nodeListTypeName("counted", "with")}.0.button`));
            await app.settled();
            expect(app.canvas.editor.document!.nodes.find(node => node.id === "counted")!.values).toEqual({with: ["LocalPosition"], without: ["Velocity"], includeDisabled: true});
            expect(app.canvas.editor.undo.history.doneOldestFirst).toEqual(["Add Filter Component", "Add Filter Component", "Set Setting", "Remove Filter Component"]);
        });

        test("a query node's Inspector shows its sections, With and Without as labelled lists whose Add sits on their heading row, and Include disabled as a labelled checkbox", async () => {
            app = new BlueprintViewTestWorld(new MemoryPlatform(), backend);
            app.palette = QUERY_PALETTE;
            await app.open(GRAPH_PATH, queryText());
            await selectNode("counted");
            expect(app.detailsSectionHeadings()).toEqual(["query.count", "Inputs", "Filters", "Debugging"]);
            const withList = nodeListTypeName("counted", "with"), withoutList = nodeListTypeName("counted", "without");
            const withPicker = fieldWidget(withList, ADD_LISTED_KEY);
            expect([app.world.entityManager.nameOf(app.component(withPicker, Parent).entity), app.component(withPicker, UiText).text]).toEqual([`${withList}.heading`, SECTION_ADD_TEXT]);
            const texts = [`${withList}.headingText`, `${withList}.0.text`, `${withoutList}.headingText`, `${withoutList}.empty`, `${nodeFlagsTypeName("counted")}.includeDisabled.label`];
            expect(texts.map(name => app.component(named(name), UiText).text)).toEqual(["With", "Health", "Without", NO_FILTER_COMPONENTS_TEXT, "Include disabled"]);
        });
    });
}
