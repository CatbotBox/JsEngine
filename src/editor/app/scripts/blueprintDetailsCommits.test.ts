import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {EntityQuery} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {UiRect, UiText, UiTextField} from "@jsengine/engine/ui";
import type {BlueprintPoint} from "../../model/blueprints";
import {GRAPH_PATH, interopText, literalsText, sampleText, TEST_FUNCTION} from "../../model/blueprints/blueprintTestGraph";
import {sectionName} from "./blueprintDetailsSections";
import {FUNCTION_TYPE_NAME} from "./blueprintFunctionDetails";
import {VARIABLES_SECTION_KEY} from "./blueprintGraphDetails";
import {blueprintEventTypeName} from "./blueprintInteropDetails";
import {nodeBoxesOf} from "./blueprintNodeBoxes";
import {BlueprintViewTestWorld} from "./blueprintViewTestHarness";
import {EditorAppFieldForms} from "./fieldForms";

const BACKENDS: readonly RenderBackendKind[] = ["cells", "pixels"];
const FIRST_WIDGET = 0;
const EMPTY_SPOT_INSET = 3;
const VARIABLE_FIELDS = "blueprint.variable.0";
const ADDED_VARIABLE_FIELDS = "blueprint.variable.1";
const ADDED_VARIABLE = "variable1";
const RENAMED_VARIABLE = "speed";
const TYPED_DEFAULT = "7";
const TYPED_LITERAL = "9";
const DUPLICATE_NAME = "amount";
const DROPPED_NAME = "dropped";
const RENAMED_FUNCTION = "bonus";
const RENAMED_EVENT = "hit";
const EVENT_TYPE_NAME = blueprintEventTypeName("scored");
const ONE_STEP = 1;
const UNSET_NUMBER_TEXT = "0";
const EMPTY_ASSET_TEXT = "None";

for (const backend of BACKENDS) {
    describe(`blueprint details fields commit when left in the ${backend} look`, () => {
        let app: BlueprintViewTestWorld;

        async function opened(text: string): Promise<BlueprintViewTestWorld> {
            app = new BlueprintViewTestWorld(new MemoryPlatform(), backend);
            await app.open(GRAPH_PATH, text);
            return app;
        }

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

        function shownText(typeName: string, key: string): string {
            return app.component(fieldWidget(typeName, key), UiTextField).text;
        }

        function variables(): readonly (readonly unknown[])[] {
            return app.canvas.editor.document!.variables.map(variable => [variable.name, variable.default]);
        }

        async function clickCanvasAt(local: BlueprintPoint): Promise<void> {
            const box = app.project.blueprints.placement.box!;
            const x = box.left + local.x, y = box.top + local.y;
            await app.frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
            await app.frame({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
            await app.settled();
        }

        async function clickEmptyCanvas(): Promise<void> {
            const size = app.project.blueprints.placement.size;
            await clickCanvasAt({x: size.width - EMPTY_SPOT_INSET, y: size.height - EMPTY_SPOT_INSET});
        }

        async function clickNodeHeader(nodeId: string): Promise<void> {
            const box = nodeBoxesOf(app.canvas.editor.layout!, app.canvas.view, app.project.blueprints.look.placementStep).get(nodeId)!;
            await clickCanvasAt({x: box.left + box.width * HALF, y: box.top + box.header * HALF});
        }

        async function type(typeName: string, key: string, text: string): Promise<void> {
            await app.focus(fieldWidget(typeName, key));
            await app.frame({type: "text", text});
        }

        test("a variable's name and default typed and left by clicking the canvas or pressing Tab are committed, one undo step each", async () => {
            await opened(sampleText());
            const undo = app.canvas.editor.undo, before = undo.depth;
            await type(VARIABLE_FIELDS, "name", RENAMED_VARIABLE);
            await clickEmptyCanvas();
            expect([variables(), undo.depth - before]).toEqual([[[RENAMED_VARIABLE, 1]], ONE_STEP]);
            await type(VARIABLE_FIELDS, "default", TYPED_DEFAULT);
            await app.press(Key.Tab);
            await app.settled();
            expect([variables(), undo.depth - before]).toEqual([[[RENAMED_VARIABLE, Number(TYPED_DEFAULT)]], ONE_STEP + ONE_STEP]);
        });

        test("a node's input value typed and left by selecting another node is committed before the details change", async () => {
            await opened(sampleText());
            await clickNodeHeader("add");
            await type("blueprint.node.add", "b", TYPED_LITERAL);
            await clickNodeHeader("print");
            expect([app.canvas.editor.document!.nodes.find(node => node.id === "add")!.values, app.canvas.editor.selection.nodes]).toEqual([{a: 2, b: Number(TYPED_LITERAL)}, ["print"]]);
        });

        test("an input with no stored value shows what its node shows: the default number instead of no number, and None for no asset", async () => {
            await opened(literalsText());
            await clickNodeHeader("draw");
            expect([shownText("blueprint.node.draw", "times"), app.component(fieldWidget("blueprint.node.draw", "sound"), UiText).text]).toEqual([UNSET_NUMBER_TEXT, EMPTY_ASSET_TEXT]);
        });

        test("a duplicate name left by clicking away warns and shows the old name again, and Escape drops a typed name", async () => {
            await opened(sampleText());
            await app.click(named(`${sectionName(VARIABLES_SECTION_KEY)}.add`));
            await app.settled();
            await type(ADDED_VARIABLE_FIELDS, "name", DUPLICATE_NAME);
            await clickEmptyCanvas();
            expect([variables(), app.project.workspace!.status?.level, shownText(ADDED_VARIABLE_FIELDS, "name")]).toEqual([[[DUPLICATE_NAME, 1], [ADDED_VARIABLE, 0]], "warn", ADDED_VARIABLE]);
            await type(ADDED_VARIABLE_FIELDS, "name", DROPPED_NAME);
            await app.press(Key.Escape);
            await clickEmptyCanvas();
            expect([variables(), shownText(ADDED_VARIABLE_FIELDS, "name")]).toEqual([[[DUPLICATE_NAME, 1], [ADDED_VARIABLE, 0]], ADDED_VARIABLE]);
        });

        test("a function's and a custom event's new names are committed by leaving their fields", async () => {
            await opened(interopText());
            await clickNodeHeader("scored");
            await type(EVENT_TYPE_NAME, "event", RENAMED_EVENT);
            await clickEmptyCanvas();
            expect(app.canvas.editor.document!.nodes.find(node => node.id === "scored")!.values.event).toBe(RENAMED_EVENT);
            app.canvas.editor.showGraph(TEST_FUNCTION);
            await app.settled();
            await type(FUNCTION_TYPE_NAME, "name", RENAMED_FUNCTION);
            await app.press(Key.Tab);
            await app.settled();
            expect(app.canvas.editor.fileDocument!.functions.map(each => each.name)).toEqual([RENAMED_FUNCTION]);
        });
    });
}
