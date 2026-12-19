import {afterEach, describe, expect, MemoryPlatform, test, UiFullLayoutCheckSystem} from "@jsengine/engine/testing";
import {EntityQuery} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import type {Modifiers} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import type {BlueprintPoint} from "../../model/blueprints";
import {GRAPH_PATH, sampleText} from "../../model/blueprints/blueprintTestGraph";
import {nodeBoxesOf} from "./blueprintNodeBoxes";
import {BlueprintViewTestWorld} from "./blueprintViewTestHarness";
import {EditorAppFieldForms} from "./fieldForms";

const BACKENDS: readonly RenderBackendKind[] = ["cells", "pixels"];
const DRAG_STEPS = 4;
const DRAG_ACROSS = 10;
const DRAG_DOWN = 2;
const PAN_ACROSS = -14;
const PAN_DOWN = 5;
const EMPTY_SPOT_INSET = 3;
const WHEEL_DOWN = -1;
const COMMAND = {ctrl: true};
const LITERAL_TEXT = "5";
const PALETTE_QUERY = "Round";
const FIRST_WIDGET = 0;
const OTHER_GRAPH_PATH = "blueprints/jumper.blueprint.json";
const NARROW_SCREEN_WIDTH = 150;
const TALL_SCREEN_HEIGHT = 60;

for (const backend of BACKENDS) {
    describe(`the blueprint graph view's layout in the ${backend} look`, () => {
        let app: BlueprintViewTestWorld;
        let check: UiFullLayoutCheckSystem;

        afterEach(() => app.dispose());

        function boxes() {
            return nodeBoxesOf(app.canvas.editor.layout!, app.canvas.view, app.project.blueprints.look.placementStep);
        }

        function headerPoint(nodeId: string): BlueprintPoint {
            const box = boxes().get(nodeId)!;
            return {x: box.left + box.width * HALF, y: box.top + box.header * HALF};
        }

        function onScreen(local: BlueprintPoint): BlueprintPoint {
            const box = app.project.blueprints.placement.box!;
            return {x: box.left + local.x, y: box.top + local.y};
        }

        async function drag(from: BlueprintPoint, to: BlueprintPoint, button: PointerButton): Promise<void> {
            const start = onScreen(from), end = onScreen(to);
            await app.frame({type: "pointerMove", ...start, ...NO_MODIFIERS}, {type: "pointerDown", button, ...start, ...NO_MODIFIERS});
            for (let step = 1; step <= DRAG_STEPS; step++) {
                const share = step / DRAG_STEPS;
                await app.frame({type: "pointerMove", x: start.x + (end.x - start.x) * share, y: start.y + (end.y - start.y) * share, ...NO_MODIFIERS});
            }
            await app.frame({type: "pointerUp", button, ...end, ...NO_MODIFIERS});
        }

        async function click(at: BlueprintPoint, button: PointerButton): Promise<void> {
            const point = onScreen(at);
            await app.frame({type: "pointerMove", ...point, ...NO_MODIFIERS}, {type: "pointerDown", button, ...point, ...NO_MODIFIERS});
            await app.frame({type: "pointerUp", button, ...point, ...NO_MODIFIERS});
        }

        async function chord(key: Key, modifiers: Partial<Modifiers>): Promise<void> {
            await app.frame({type: "keyDown", key, repeat: false, ...NO_MODIFIERS, ...modifiers}, {type: "keyUp", key, ...NO_MODIFIERS, ...modifiers});
            await app.settled();
        }

        function fieldWidget(typeName: string, key: string): Entity {
            const forms = [...app.world.resources.getOrCreate(EditorAppFieldForms).forms];
            const binding = forms.map(form => form.bindingOf(typeName, key)).find(found => found !== undefined);
            if (binding === undefined) throw new Error(`the Inspector shows no ${typeName}.${key}`);
            return binding.drawer.widgets[FIRST_WIDGET];
        }

        function resize(width: number, height: number): void {
            new EntityQuery(app.world, [Camera, ScreenSize]).stream({write: {screenSize: ScreenSize}}).consume(({screenSize}) => {
                screenSize.x = width;
                screenSize.y = height;
            });
        }

        function expectFullLayoutAfter(step: string): void {
            expect({step, mismatches: check.mismatches}).toEqual({step, mismatches: []});
        }

        test("opening, editing an input, panning, zooming, dragging a node, opening the palette, resizing the window and switching graphs each lay every node out as a full layout does", async () => {
            app = new BlueprintViewTestWorld(new MemoryPlatform(), backend);
            check = app.world.getOrCreateSystem(UiFullLayoutCheckSystem);
            await app.open(GRAPH_PATH, sampleText());
            expectFullLayoutAfter("opening a graph");
            await click(headerPoint("add"), PointerButton.Left);
            expectFullLayoutAfter("selecting a node");
            await app.typeAndSubmit(fieldWidget("blueprint.node.add", "b"), LITERAL_TEXT);
            await app.settled();
            expectFullLayoutAfter("editing an input in the Inspector");
            const size = app.project.blueprints.placement.size, middle = {x: size.width * HALF, y: size.height * HALF};
            await drag(middle, {x: middle.x + PAN_ACROSS, y: middle.y + PAN_DOWN}, PointerButton.Middle);
            expectFullLayoutAfter("panning the canvas");
            await app.frame({type: "pointerMove", ...onScreen(headerPoint("add")), ...NO_MODIFIERS}, {type: "wheel", delta: WHEEL_DOWN, ...onScreen(headerPoint("add")), ...NO_MODIFIERS});
            expectFullLayoutAfter("zooming with the wheel");
            await chord(Key.Minus, COMMAND);
            expectFullLayoutAfter("zooming out a step");
            const from = headerPoint("print");
            await drag(from, {x: from.x + DRAG_ACROSS, y: from.y + DRAG_DOWN}, PointerButton.Left);
            expectFullLayoutAfter("dragging a node");
            await chord(Key.Num0, COMMAND);
            expectFullLayoutAfter("resetting the zoom");
            await click({x: size.width - EMPTY_SPOT_INSET, y: size.height - EMPTY_SPOT_INSET}, PointerButton.Right);
            expectFullLayoutAfter("opening the palette");
            await app.frame({type: "text", text: PALETTE_QUERY});
            expectFullLayoutAfter("searching the palette");
            await app.press(Key.Enter);
            await app.settled();
            expectFullLayoutAfter("adding a node from the palette");
            resize(NARROW_SCREEN_WIDTH, TALL_SCREEN_HEIGHT);
            await app.frame();
            expectFullLayoutAfter("resizing the window");
            await app.files.write(OTHER_GRAPH_PATH, sampleText());
            app.project.blueprints.open(OTHER_GRAPH_PATH);
            await app.settled();
            await app.frame();
            expectFullLayoutAfter("opening a second graph");
            app.project.blueprints.open(GRAPH_PATH);
            await app.settled();
            await app.frame();
            expectFullLayoutAfter("switching back to the first graph");
        });
    });
}
