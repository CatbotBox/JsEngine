import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {EntityQuery} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import type {SceneJsonObject} from "@jsengine/engine/scene";
import {UiMenuRow, UiPicker, UiRect, UiText} from "@jsengine/engine/ui";
import type {UiPickerItemListing} from "@jsengine/engine/ui";
import {BLUEPRINT_REPORT_DELAY_MS, EVENT_GRAPH, graphTitleOf} from "../../model/blueprints";
import type {BlueprintPoint} from "../../model/blueprints";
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
import {BlueprintViewTestWorld} from "./blueprintViewTestHarness";

const BACKENDS: readonly RenderBackendKind[] = ["cells", "pixels"];
const BODY_NODES = ["addEntry", "double", "added"];
const EVENT_GRAPH_TITLE = "Event Graph";
const DRAG_ACROSS = 10;
const EMPTY_SPOT_INSET = 3;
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

        function graphChoices(): readonly unknown[] {
            const titles = app.project.commands.blueprint.showGraph.choices().map(graphTitleOf);
            const shown = app.component(app.entityNamed(BLUEPRINT_GRAPH_SELECTOR), UiText).text;
            return [titles, titles.findIndex(title => dropdownText(title) === shown)];
        }

        function paletteLabels(listing: UiPickerItemListing): string[] {
            return app.component(app.entity("blueprintPalette"), UiPicker).items.filter(item => item.listing === listing).map(item => item.label);
        }

        async function pickGraph(title: string): Promise<void> {
            await app.click(app.entityNamed(BLUEPRINT_GRAPH_SELECTOR));
            const index = app.project.commands.blueprint.showGraph.choices().map(graphTitleOf).indexOf(title);
            let row: Entity | undefined;
            new EntityQuery(app.world, [UiMenuRow, UiRect]).stream({read: {menuRow: UiMenuRow}}, {includeEntity: true}).forEach(({entity, menuRow}) => {
                if (menuRow.index === index) row = entity;
            });
            if (row === undefined) throw new Error(`the graph menu shows no ${title}`);
            await app.click(row);
            await app.settle();
        }

        function emptySpot(): BlueprintPoint {
            const size = app.project.blueprints.placement.size;
            return {x: size.width - EMPTY_SPOT_INSET, y: size.height - EMPTY_SPOT_INSET};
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
            const before = nodesOf(fileFunction(TEST_FUNCTION)!).find(node => node.id === "double")!.at, from = app.headerPoint("double");
            await app.dragCanvas(from, {x: from.x + DRAG_ACROSS, y: from.y});
            const moved = nodesOf(fileFunction(TEST_FUNCTION)!).find(node => node.id === "double")!.at;
            expect([moved !== before, nodesOf(app.canvas.editor.fileState!).length]).toEqual([true, nodesOf(JSON.parse(interopText())).length]);
            await pickGraph(EVENT_GRAPH_TITLE);
            await settledFrame();
            expect([app.canvas.editor.graph, shownIds().includes("callAdd")]).toEqual([EVENT_GRAPH, true]);
            await app.clickCanvas(emptySpot());
            await app.frame({type: "keyDown", key: Key.Z, repeat: false, ...NO_MODIFIERS, ...COMMAND}, {type: "keyUp", key: Key.Z, ...NO_MODIFIERS, ...COMMAND});
            await settledFrame();
            expect([app.canvas.editor.graph, nodesOf(fileFunction(TEST_FUNCTION)!).find(node => node.id === "double")!.at, graphChoices()[1]]).toEqual([TEST_FUNCTION, before, 1]);
        });

        test("the Functions section's Add adds and shows a function with entry and return nodes, whose details rename it, export it, edit its inputs and remove it", async () => {
            await opened(sampleText());
            await app.click(app.entityNamed(`${sectionName(FUNCTIONS_SECTION_KEY)}.add`));
            await settledFrame();
            expect([app.canvas.editor.graph, shownIds(), graphChoices()]).toEqual([ADDED_FUNCTION, ["entry1", "return1"], [[EVENT_GRAPH_TITLE, ADDED_FUNCTION], 1]]);
            await app.typeAndSubmit(app.fieldWidget(FUNCTION_TYPE_NAME, "name"), RENAMED_FUNCTION);
            await settledFrame();
            expect([app.canvas.editor.graph, graphChoices()[0]]).toEqual([RENAMED_FUNCTION, [EVENT_GRAPH_TITLE, RENAMED_FUNCTION]]);
            await app.click(app.fieldWidget(FUNCTION_TYPE_NAME, "exported"));
            await settledFrame();
            await app.click(app.entityNamed(`${sectionName(FUNCTION_SIDE_TEXTS.inputs.key)}.add`));
            await settledFrame();
            await app.typeAndSubmit(app.fieldWidget(FIRST_INPUT, "name"), RENAMED_INPUT);
            await settledFrame();
            await app.pickFrom(app.fieldWidget(FIRST_INPUT, "type"), "vec2");
            await settledFrame();
            expect([fileFunction(RENAMED_FUNCTION)?.exported, fileFunction(RENAMED_FUNCTION)?.inputs]).toEqual([true, [{name: RENAMED_INPUT, type: "vec2"}]]);
            await app.click(app.entityNamed(REMOVE_FUNCTION_BUTTON));
            await settledFrame();
            expect([app.canvas.editor.graph, app.canvas.editor.fileState?.functions, graphChoices()]).toEqual([EVENT_GRAPH, [], [[EVENT_GRAPH_TITLE], 0]]);
        });

        test("a selected custom event's details rename it and edit its parameters, and the graph's raise node follows", async () => {
            await opened();
            await app.clickCanvas(app.headerPoint("scored"));
            await app.typeAndSubmit(app.fieldWidget(EVENT_TYPE_NAME, "event"), RENAMED_EVENT);
            await settledFrame();
            expect(storedValues("raise")).toEqual({event: `Mover.${RENAMED_EVENT}`, points: 1});
            await app.typeAndSubmit(app.fieldWidget(`${EVENT_PARAMETERS}.0`, "name"), RENAMED_PARAMETER);
            await settledFrame();
            expect([storedValues("raise"), app.canvas.editor.document!.links.some(([from, to]) => from === "scored.score" && to === "raise.score")]).toEqual([{event: `Mover.${RENAMED_EVENT}`, score: 1}, true]);
            await app.click(app.entityNamed(`${sectionName(EVENT_PARAMETERS_KEY)}.add`));
            await settledFrame();
            await app.click(app.entityNamed(`${EVENT_PARAMETERS}.0.item.button`));
            await settledFrame();
            expect([storedValues("scored"), storedValues("raise")]).toEqual([{event: RENAMED_EVENT, parameters: [{name: "parameter1", type: "number"}]}, {event: `Mover.${RENAMED_EVENT}`}]);
        });

        test("a double-click on a call node or its Open button shows the called function, whose palette offers a Return and no Custom Event", async () => {
            await opened();
            const at = app.headerPoint("callAdd");
            await app.clickCanvas(at);
            await app.clickCanvas(at);
            await settledFrame();
            expect([app.canvas.editor.graph, shownIds()]).toEqual([TEST_FUNCTION, BODY_NODES]);
            await pickGraph(EVENT_GRAPH_TITLE);
            await settledFrame();
            await app.clickCanvas(app.headerPoint("callAdd"));
            await settledFrame();
            await app.click(app.entityNamed(OPEN_FUNCTION_BUTTON));
            await settledFrame();
            expect(app.canvas.editor.graph).toBe(TEST_FUNCTION);
            await app.clickCanvas(emptySpot(), PointerButton.Right);
            expect([paletteLabels("browsing"), paletteLabels("searching")]).toEqual([["Events ▸", "Debug ▸", "Math ▸", "Entities ▸", "Variables ▸", "Functions ▸"], [...TEST_PALETTE.map(entry => entry.title), "Return"]]);
        });

        test("a wire dropped on empty canvas from an execution input offers a Custom Event, which connects its then pin to that input", async () => {
            const state = sampleState();
            await opened(JSON.stringify({...state, links: [["add.value", "print.value"]]}));
            await app.dragCanvas(app.pinPoint("print.in", "in"), emptySpot());
            await settledFrame();
            expect([paletteLabels("browsing"), paletteLabels("searching")]).toEqual([["Events ▸", "Debug › Print"], ["Custom Event", "Tick", "Print"]]);
            await app.frame({type: "text", text: "Custom"});
            await app.press(Key.Enter);
            await reported();
            expect([storedValues("custom1"), app.canvas.editor.document!.links.at(-1)]).toEqual([{event: "event1", parameters: []}, ["custom1.then", "print.in"]]);
        });
    });
}
