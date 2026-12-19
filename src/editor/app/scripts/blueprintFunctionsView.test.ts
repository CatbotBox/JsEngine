import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {EntityQuery} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import type {SceneJsonObject} from "@jsengine/engine/scene";
import {UiMenuRow, UiPicker, UiRect, UiText} from "@jsengine/engine/ui";
import type {UiPickerItemListing} from "@jsengine/engine/ui";
import {BLUEPRINT_REPORT_DELAY_MS, EVENT_GRAPH, graphTitleOf} from "../../model/blueprints";
import type {BlueprintPoint, BlueprintReportPinDirection} from "../../model/blueprints";
import {functionNamed} from "../../model/blueprints/blueprintFunctionEdits";
import {nodesOf} from "../../model/blueprints/blueprintGraphJson";
import {allNodesOf} from "../../model/blueprints/blueprintPinEdits";
import {GRAPH_PATH, interopText, sampleState, sampleText, TEST_FUNCTION, TEST_PALETTE} from "../../model/blueprints/blueprintTestGraph";
import {dropdownText} from "../../model/toolbarTexts";
import {BLUEPRINT_GRAPH_SELECTOR} from "./blueprintGraphSelect";
import {sectionName} from "./blueprintDetailsSections";
import {FUNCTION_SIDE_TEXTS, FUNCTION_TYPE_NAME, REMOVE_FUNCTION_BUTTON} from "./blueprintFunctionDetails";
import {FUNCTIONS_SECTION_KEY} from "./blueprintGraphDetails";
import {blueprintEventTypeName, EVENT_PARAMETERS_KEY, OPEN_FUNCTION_BUTTON} from "./blueprintInteropDetails";
import {nodeBoxesOf, pinEndAnchor} from "./blueprintNodeBoxes";
import type {BlueprintNodeBoxes} from "./blueprintNodeBoxes";
import {BlueprintViewTestWorld} from "./blueprintViewTestHarness";
import {EditorAppFieldForms} from "./fieldForms";

const BACKENDS: readonly RenderBackendKind[] = ["cells", "pixels"];
const BODY_NODES = ["addEntry", "double", "added"];
const EVENT_GRAPH_TITLE = "Event Graph";
const DRAG_STEPS = 4;
const DRAG_ACROSS = 10;
const EMPTY_SPOT_INSET = 3;
const FIRST_WIDGET = 0;
const COMMAND = {ctrl: true};
const ADDED_FUNCTION = "function1";
const RENAMED_FUNCTION = "bonus";
const RENAMED_INPUT = "amount";
const RENAMED_EVENT = "hit";
const RENAMED_PARAMETER = "score";
const EVENT_TYPE_NAME = blueprintEventTypeName("scored");
const EVENT_PARAMETERS = `${EVENT_TYPE_NAME}.parameters`;
const FIRST_INPUT = `${FUNCTION_TYPE_NAME}.inputs.0`;

for (const backend of BACKENDS) {
    describe(`blueprint functions and custom events in the ${backend} look`, () => {
        let app: BlueprintViewTestWorld;

        async function opened(text = interopText()): Promise<BlueprintViewTestWorld> {
            app = new BlueprintViewTestWorld(new MemoryPlatform(), backend);
            await app.open(GRAPH_PATH, text);
            return app;
        }

        afterEach(() => app.dispose());

        function named(name: string): Entity {
            let found: Entity | undefined;
            new EntityQuery(app.world, [UiRect]).stream({}, {includeEntity: true, includeDisabled: true}).forEach(({entity}) => {
                if (app.world.entityManager.nameOf(entity) === name) found = entity;
            });
            if (found === undefined) throw new Error(`no entity named ${name}`);
            return found;
        }

        function graphChoices(): readonly unknown[] {
            const titles = app.project.commands.blueprint.showGraph.choices().map(graphTitleOf);
            const shown = app.component(named(BLUEPRINT_GRAPH_SELECTOR), UiText).text;
            return [titles, titles.findIndex(title => dropdownText(title) === shown)];
        }

        function paletteLabels(listing: UiPickerItemListing): string[] {
            return app.component(app.entity("blueprintPalette"), UiPicker).items.filter(item => item.listing === listing).map(item => item.label);
        }

        async function pickGraph(title: string): Promise<void> {
            await app.click(named(BLUEPRINT_GRAPH_SELECTOR));
            const index = app.project.commands.blueprint.showGraph.choices().map(graphTitleOf).indexOf(title);
            let row: Entity | undefined;
            new EntityQuery(app.world, [UiMenuRow, UiRect]).stream({read: {menuRow: UiMenuRow}}, {includeEntity: true}).forEach(({entity, menuRow}) => {
                if (menuRow.index === index) row = entity;
            });
            if (row === undefined) throw new Error(`the graph menu shows no ${title}`);
            await app.click(row);
            await app.settle();
        }

        function fieldWidget(typeName: string, key: string): Entity {
            const forms = [...app.world.resources.getOrCreate(EditorAppFieldForms).forms];
            const binding = forms.map(form => form.bindingOf(typeName, key)).find(found => found !== undefined);
            if (binding === undefined) throw new Error(`the Inspector shows no ${typeName}.${key}`);
            return binding.drawer.widgets[FIRST_WIDGET];
        }

        function boxes(): BlueprintNodeBoxes {
            return nodeBoxesOf(app.canvas.editor.layout!, app.canvas.view, app.project.blueprints.look.placementStep);
        }

        function headerPoint(nodeId: string): BlueprintPoint {
            const box = boxes().get(nodeId)!;
            return {x: box.left + box.width * HALF, y: box.top + box.header * HALF};
        }

        function emptySpot(): BlueprintPoint {
            const size = app.project.blueprints.placement.size;
            return {x: size.width - EMPTY_SPOT_INSET, y: size.height - EMPTY_SPOT_INSET};
        }

        function onScreen(local: BlueprintPoint): BlueprintPoint {
            const box = app.project.blueprints.placement.box!;
            return {x: box.left + local.x, y: box.top + local.y};
        }

        async function click(at: BlueprintPoint, button: PointerButton = PointerButton.Left): Promise<void> {
            const point = onScreen(at);
            await app.frame({type: "pointerMove", ...point, ...NO_MODIFIERS}, {type: "pointerDown", button, ...point, ...NO_MODIFIERS});
            await app.frame({type: "pointerUp", button, ...point, ...NO_MODIFIERS});
        }

        async function drag(from: BlueprintPoint, to: BlueprintPoint): Promise<void> {
            const start = onScreen(from), end = onScreen(to);
            await app.frame({type: "pointerMove", ...start, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, ...start, ...NO_MODIFIERS});
            for (let step = 1; step <= DRAG_STEPS; step++) {
                const share = step / DRAG_STEPS;
                await app.frame({type: "pointerMove", x: start.x + (end.x - start.x) * share, y: start.y + (end.y - start.y) * share, ...NO_MODIFIERS});
            }
            await app.frame({type: "pointerUp", button: PointerButton.Left, ...end, ...NO_MODIFIERS});
        }

        function pinPoint(reference: string, direction: BlueprintReportPinDirection): BlueprintPoint {
            return pinEndAnchor(app.canvas.editor.layout!, boxes(), reference, direction)!;
        }

        function shownIds(): readonly string[] {
            return app.canvas.editor.layout!.nodes.map(node => node.id);
        }

        function fileFunction(name: string): SceneJsonObject | undefined {
            return functionNamed(app.canvas.editor.fileState!, name);
        }

        function storedValues(nodeId: string): unknown {
            return allNodesOf(app.canvas.editor.fileState!).find(node => node.id === nodeId)?.values;
        }

        async function settledFrame(): Promise<void> {
            await app.settled();
            await app.frame();
        }

        async function reported(): Promise<void> {
            await new Promise(done => setTimeout(done, BLUEPRINT_REPORT_DELAY_MS));
            await settledFrame();
        }

        test("the graph selector lists the event graph and each function, and picking one shows and edits that graph, with Ctrl+Z undoing there", async () => {
            await opened();
            expect(graphChoices()).toEqual([[EVENT_GRAPH_TITLE, TEST_FUNCTION], 0]);
            await pickGraph(TEST_FUNCTION);
            await settledFrame();
            expect([app.canvas.editor.graph, shownIds(), graphChoices()[1]]).toEqual([TEST_FUNCTION, BODY_NODES, 1]);
            const before = nodesOf(fileFunction(TEST_FUNCTION)!).find(node => node.id === "double")!.at, from = headerPoint("double");
            await drag(from, {x: from.x + DRAG_ACROSS, y: from.y});
            const moved = nodesOf(fileFunction(TEST_FUNCTION)!).find(node => node.id === "double")!.at;
            expect([moved !== before, nodesOf(app.canvas.editor.fileState!).length]).toEqual([true, nodesOf(JSON.parse(interopText())).length]);
            await pickGraph(EVENT_GRAPH_TITLE);
            await settledFrame();
            expect([app.canvas.editor.graph, shownIds().includes("callAdd")]).toEqual([EVENT_GRAPH, true]);
            await click(emptySpot());
            await app.frame({type: "keyDown", key: Key.Z, repeat: false, ...NO_MODIFIERS, ...COMMAND}, {type: "keyUp", key: Key.Z, ...NO_MODIFIERS, ...COMMAND});
            await settledFrame();
            expect([app.canvas.editor.graph, nodesOf(fileFunction(TEST_FUNCTION)!).find(node => node.id === "double")!.at, graphChoices()[1]]).toEqual([TEST_FUNCTION, before, 1]);
        });

        test("the Functions section's Add adds and shows a function with entry and return nodes, whose details rename it, export it, edit its inputs and remove it", async () => {
            await opened(sampleText());
            await app.click(named(`${sectionName(FUNCTIONS_SECTION_KEY)}.add`));
            await settledFrame();
            expect([app.canvas.editor.graph, shownIds(), graphChoices()]).toEqual([ADDED_FUNCTION, ["entry1", "return1"], [[EVENT_GRAPH_TITLE, ADDED_FUNCTION], 1]]);
            await app.typeAndSubmit(fieldWidget(FUNCTION_TYPE_NAME, "name"), RENAMED_FUNCTION);
            await settledFrame();
            expect([app.canvas.editor.graph, graphChoices()[0]]).toEqual([RENAMED_FUNCTION, [EVENT_GRAPH_TITLE, RENAMED_FUNCTION]]);
            await app.click(fieldWidget(FUNCTION_TYPE_NAME, "exported"));
            await settledFrame();
            await app.click(named(`${sectionName(FUNCTION_SIDE_TEXTS.inputs.key)}.add`));
            await settledFrame();
            await app.typeAndSubmit(fieldWidget(FIRST_INPUT, "name"), RENAMED_INPUT);
            await settledFrame();
            await app.pickFrom(fieldWidget(FIRST_INPUT, "type"), "vec2");
            await settledFrame();
            expect([fileFunction(RENAMED_FUNCTION)?.exported, fileFunction(RENAMED_FUNCTION)?.inputs]).toEqual([true, [{name: RENAMED_INPUT, type: "vec2"}]]);
            await app.click(named(REMOVE_FUNCTION_BUTTON));
            await settledFrame();
            expect([app.canvas.editor.graph, app.canvas.editor.fileState?.functions, graphChoices()]).toEqual([EVENT_GRAPH, [], [[EVENT_GRAPH_TITLE], 0]]);
        });

        test("a selected custom event's details rename it and edit its parameters, and the graph's raise node follows", async () => {
            await opened();
            await click(headerPoint("scored"));
            await app.typeAndSubmit(fieldWidget(EVENT_TYPE_NAME, "event"), RENAMED_EVENT);
            await settledFrame();
            expect(storedValues("raise")).toEqual({event: `Mover.${RENAMED_EVENT}`, points: 1});
            await app.typeAndSubmit(fieldWidget(`${EVENT_PARAMETERS}.0`, "name"), RENAMED_PARAMETER);
            await settledFrame();
            expect([storedValues("raise"), app.canvas.editor.document!.links.some(([from, to]) => from === "scored.score" && to === "raise.score")]).toEqual([{event: `Mover.${RENAMED_EVENT}`, score: 1}, true]);
            await app.click(named(`${sectionName(EVENT_PARAMETERS_KEY)}.add`));
            await settledFrame();
            await app.click(named(`${EVENT_PARAMETERS}.0.item.button`));
            await settledFrame();
            expect([storedValues("scored"), storedValues("raise")]).toEqual([{event: RENAMED_EVENT, parameters: [{name: "parameter1", type: "number"}]}, {event: `Mover.${RENAMED_EVENT}`}]);
        });

        test("a double-click on a call node or its Open button shows the called function, whose palette offers a Return and no Custom Event", async () => {
            await opened();
            const at = headerPoint("callAdd");
            await click(at);
            await click(at);
            await settledFrame();
            expect([app.canvas.editor.graph, shownIds()]).toEqual([TEST_FUNCTION, BODY_NODES]);
            await pickGraph(EVENT_GRAPH_TITLE);
            await settledFrame();
            await click(headerPoint("callAdd"));
            await settledFrame();
            await app.click(named(OPEN_FUNCTION_BUTTON));
            await settledFrame();
            expect(app.canvas.editor.graph).toBe(TEST_FUNCTION);
            await click(emptySpot(), PointerButton.Right);
            expect([paletteLabels("browsing"), paletteLabels("searching")]).toEqual([["Events ▸", "Debug ▸", "Math ▸", "Entities ▸", "Variables ▸", "Functions ▸"], [...TEST_PALETTE.map(entry => entry.title), "Return"]]);
        });

        test("a wire dropped on empty canvas from an execution input offers a Custom Event, which connects its then pin to that input", async () => {
            const state = sampleState();
            await opened(JSON.stringify({...state, links: [["add.value", "print.value"]]}));
            await drag(pinPoint("print.in", "in"), emptySpot());
            await settledFrame();
            expect([paletteLabels("browsing"), paletteLabels("searching")]).toEqual([["Events ▸", "Debug › Print"], ["Custom Event", "Tick", "Print"]]);
            await app.frame({type: "text", text: "Custom"});
            await app.press(Key.Enter);
            await reported();
            expect([storedValues("custom1"), app.canvas.editor.document!.links.at(-1)]).toEqual([{event: "event1", parameters: []}, ["custom1.then", "print.in"]]);
        });
    });
}
