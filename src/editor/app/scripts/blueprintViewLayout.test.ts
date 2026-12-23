import {afterEach, describe, expect, MemoryPlatform, test, UiFullLayoutCheckSystem} from "@jsengine/engine/testing";
import {EntityQuery} from "@jsengine/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {GRAPH_PATH, sampleText} from "../../model/blueprints/blueprintTestGraph";
import {BlueprintViewTestWorld} from "./blueprintViewTestHarness";

const BACKENDS: readonly RenderBackendKind[] = ["cells", "pixels"];
const DRAG_ACROSS = 10;
const DRAG_DOWN = 2;
const PAN_ACROSS = -14;
const PAN_DOWN = 5;
const EMPTY_SPOT_INSET = 3;
const WHEEL_DOWN = -1;
const COMMAND = {ctrl: true};
const LITERAL_TEXT = "5";
const PALETTE_QUERY = "Round";
const OTHER_GRAPH_PATH = "blueprints/jumper.blueprint.json";
const NARROW_SCREEN_WIDTH = 150;
const TALL_SCREEN_HEIGHT = 60;

for (const backend of BACKENDS) {
    describe(`the blueprint graph view's layout in the ${backend} look`, () => {
        let app: BlueprintViewTestWorld;
        let check: UiFullLayoutCheckSystem;

        afterEach(() => app.dispose());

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
            await app.clickCanvas(app.headerPoint("add"), PointerButton.Left);
            expectFullLayoutAfter("selecting a node");
            await app.typeAndSubmit(app.fieldWidget("blueprint.node.add", "b"), LITERAL_TEXT);
            await app.settled();
            expectFullLayoutAfter("editing an input in the Inspector");
            const size = app.project.blueprints.placement.size, middle = {x: size.width * HALF, y: size.height * HALF};
            await app.dragCanvas(middle, {x: middle.x + PAN_ACROSS, y: middle.y + PAN_DOWN}, PointerButton.Middle);
            expectFullLayoutAfter("panning the canvas");
            await app.frame({type: "pointerMove", ...app.onScreen(app.headerPoint("add")), ...NO_MODIFIERS}, {type: "wheel", delta: WHEEL_DOWN, ...app.onScreen(app.headerPoint("add")), ...NO_MODIFIERS});
            expectFullLayoutAfter("zooming with the wheel");
            await app.chord(Key.Minus, COMMAND);
            expectFullLayoutAfter("zooming out a step");
            const from = app.headerPoint("print");
            await app.dragCanvas(from, {x: from.x + DRAG_ACROSS, y: from.y + DRAG_DOWN}, PointerButton.Left);
            expectFullLayoutAfter("dragging a node");
            await app.chord(Key.Num0, COMMAND);
            expectFullLayoutAfter("resetting the zoom");
            await app.clickCanvas({x: size.width - EMPTY_SPOT_INSET, y: size.height - EMPTY_SPOT_INSET}, PointerButton.Right);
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
