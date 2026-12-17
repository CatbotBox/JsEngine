import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {EntityQuery, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import type {Modifiers} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {Children} from "@jsengine/engine/translation";
import {UiBox, UiOffset, UiPicker, UiPickerState, UiRect, UiTabs, UiTabsState, UiText, UiTooltip} from "@jsengine/engine/ui";
import {UI_LINE_FLOATS, UI_LINE_X0, UI_LINE_Y0, UiLines} from "@jsengine/engine/ui/lines";
import type {BlueprintPoint, BlueprintReportPinDirection} from "../../model/blueprints";
import {savedTextOf} from "../../model/blueprints/blueprintFileAccess";
import {GRAPH_PATH, sampleText, TEST_PALETTE} from "../../model/blueprints/blueprintTestGraph";
import {TAB_DIRTY_MARKER} from "../../model/sceneTabs";
import {nodeBoxesOf, pinEndAnchor} from "./blueprintNodeBoxes";
import type {BlueprintNodeBoxes} from "./blueprintNodeBoxes";
import {BlueprintViewTestWorld} from "./blueprintViewTestHarness";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppFieldForms} from "./fieldForms";

const BACKENDS: readonly RenderBackendKind[] = ["cells", "pixels"];
const GRAPH_TAB_TITLE = "mover.blueprint.json";
const DRAG_STEPS = 4;
const DRAG_ACROSS = 10;
const DRAG_DOWN = 2;
const EMPTY_SPOT_INSET = 3;
const SAME_POINT = 1e-6;
const PALETTE_QUERY = "Round";
const LITERAL_TEXT = "5";
const LITERAL_VALUE = 5;
const NODE_PROBLEM = {nodeId: "print", subject: "print", message: "value needs a number"};
const GRAPH_PROBLEM = {subject: "Mover", message: "runs on nothing"};
const COMMAND = {ctrl: true};
const HEADER_PART = 0;
const TITLE_PART = 0;
const FIRST_WIDGET = 0;
const SCENE_TAB = 0;
const ADDED_VARIABLE = "variable1";
const ADDED_VARIABLE_FIELDS = "blueprint.variable.1";
const RENAMED_VARIABLE = "speed";

for (const backend of BACKENDS) {
    describe(`the blueprint graph view in the ${backend} look`, () => {
        let app: BlueprintViewTestWorld;

        async function opened(text = sampleText()): Promise<BlueprintViewTestWorld> {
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

        function childrenOf(entity: Entity): readonly Entity[] {
            return app.world.entityManager.getComponent<Children>(entity, Children)?.children ?? [];
        }

        function nodeTitle(nodeId: string): string {
            return app.component(childrenOf(childrenOf(named(`blueprintNode.${nodeId}`))[HEADER_PART])[TITLE_PART], UiText).text;
        }

        function nodeAt(nodeId: string): readonly number[] {
            return app.canvas.editor.document!.nodes.find(node => node.id === nodeId)!.at;
        }

        function shown(name: string): boolean {
            return app.world.entityManager.isEnabled(app.entity(name));
        }

        function tabTitles(): readonly string[] {
            return app.component(app.entity("sceneTabs"), UiTabs).titles;
        }

        function segmentsFrom(lines: UiLines, from: BlueprintPoint): readonly number[] {
            const starts: number[] = [];
            for (let index = 0; index < lines.count; index++) {
                const x = lines.points[index * UI_LINE_FLOATS + UI_LINE_X0], y = lines.points[index * UI_LINE_FLOATS + UI_LINE_Y0];
                if (Math.abs(x - from.x) < SAME_POINT && Math.abs(y - from.y) < SAME_POINT) starts.push(index);
            }
            return starts;
        }

        function boxes(): BlueprintNodeBoxes {
            return nodeBoxesOf(app.canvas.editor.layout!, app.canvas.view, app.project.blueprints.look.placementStep);
        }

        function pinPoint(reference: string, direction: BlueprintReportPinDirection): BlueprintPoint {
            return pinEndAnchor(app.canvas.editor.layout!, boxes(), reference, direction)!;
        }

        function headerPoint(nodeId: string): BlueprintPoint {
            const box = boxes().get(nodeId)!;
            return {x: box.left + box.width * HALF, y: box.top + box.header * HALF};
        }

        function onScreen(local: BlueprintPoint): BlueprintPoint {
            const box = app.project.blueprints.placement.box!;
            return {x: box.left + local.x, y: box.top + local.y};
        }

        async function drag(from: BlueprintPoint, to: BlueprintPoint, button: PointerButton = PointerButton.Left): Promise<void> {
            const start = onScreen(from), end = onScreen(to);
            await app.frame({type: "pointerMove", ...start, ...NO_MODIFIERS}, {type: "pointerDown", button, ...start, ...NO_MODIFIERS});
            for (let step = 1; step <= DRAG_STEPS; step++) {
                const share = step / DRAG_STEPS;
                await app.frame({type: "pointerMove", x: start.x + (end.x - start.x) * share, y: start.y + (end.y - start.y) * share, ...NO_MODIFIERS});
            }
            await app.frame({type: "pointerUp", button, ...end, ...NO_MODIFIERS});
        }

        async function click(at: BlueprintPoint, button: PointerButton = PointerButton.Left): Promise<void> {
            const point = onScreen(at);
            await app.frame({type: "pointerMove", ...point, ...NO_MODIFIERS}, {type: "pointerDown", button, ...point, ...NO_MODIFIERS});
            await app.frame({type: "pointerUp", button, ...point, ...NO_MODIFIERS});
        }

        async function chord(key: Key, modifiers: Partial<Modifiers>): Promise<void> {
            await app.frame({type: "keyDown", key, repeat: false, ...NO_MODIFIERS, ...modifiers}, {type: "keyUp", key, ...NO_MODIFIERS, ...modifiers});
            await app.settled();
        }

        async function pressTab(index: number): Promise<void> {
            const rect = app.component(app.component(app.entity("sceneTabs"), UiTabsState).titles[index], UiRect);
            const x = rect.x + rect.width * HALF, y = rect.y + rect.height * HALF;
            await app.frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
            await app.frame({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        }

        test("opening a graph adds its tab after the scene tabs, shows the canvas instead of the Scene view and draws every node with its title and wires", async () => {
            await opened();
            const look = editorAppLookOf(app.world).blueprint;
            expect([tabTitles().at(-1), app.component(app.entity("sceneTabs"), UiTabs).active]).toEqual([GRAPH_TAB_TITLE, tabTitles().length - 1]);
            expect([shown("blueprintView"), shown("sceneView"), shown("blueprintDetails")]).toEqual([true, false, true]);
            expect(["tick", "print", "add", "amount"].map(nodeTitle)).toEqual(["event.tick", "debug.print", "math.add", "variable.get"]);
            const lines = app.component(app.entity("blueprintCanvas"), UiLines);
            const exec = segmentsFrom(lines, pinPoint("tick.then", "out")), data = segmentsFrom(lines, pinPoint("add.value", "out"));
            expect(exec.map(index => [lines.colors[index], lines.thicknesses[index]])).toEqual([[look.wires.exec, look.wires.execThickness]]);
            expect(data.map(index => [lines.colors[index], lines.thicknesses[index]])).toEqual([[look.wires.byType.number, look.wires.dataThickness]]);
        });

        test("dragging a node by its header moves it as one undo step that Ctrl+Z takes back", async () => {
            await opened();
            const before = nodeAt("print"), [beforeX, beforeY] = before, from = headerPoint("print"), scale = app.canvas.view.scale;
            const drawnBefore = app.component(named("blueprintNode.print"), UiOffset).x;
            await drag(from, {x: from.x + DRAG_ACROSS, y: from.y + DRAG_DOWN});
            expect(nodeAt("print")).toEqual([beforeX + Math.round(DRAG_ACROSS / scale.x), beforeY + Math.round(DRAG_DOWN / scale.y)]);
            expect(app.component(named("blueprintNode.print"), UiOffset).x - drawnBefore).toBeCloseTo(DRAG_ACROSS);
            await chord(Key.Z, COMMAND);
            expect(nodeAt("print")).toEqual(before);
        });

        test("dragging a wire from an output pin onto a fitting input connects the two pins", async () => {
            await opened();
            await drag(pinPoint("amount.value", "out"), pinPoint("add.b", "in"));
            expect(app.canvas.editor.document!.links.some(([from, to]) => from === "amount.value" && to === "add.b")).toBe(true);
        });

        test("a right click on empty canvas opens the node palette at the pointer, and choosing an entry adds that node", async () => {
            await opened();
            const size = app.project.blueprints.placement.size;
            await click({x: size.width - EMPTY_SPOT_INSET, y: size.height - EMPTY_SPOT_INSET}, PointerButton.Right);
            const palette = app.entity("blueprintPalette");
            expect(app.component(palette, UiPicker).items.map(item => item.label)).toEqual(TEST_PALETTE.map(entry => entry.title));
            expect(app.component(palette, UiPickerState).popup).not.toBe(NULL_ENTITY);
            await app.frame({type: "text", text: PALETTE_QUERY});
            await app.press(Key.Enter);
            await app.settled();
            expect(app.canvas.editor.document!.nodes.some(node => node.type === "math.round")).toBe(true);
        });

        function fieldWidget(typeName: string, key: string): Entity {
            const forms = [...app.world.resources.getOrCreate(EditorAppFieldForms).forms];
            const binding = forms.map(form => form.bindingOf(typeName, key)).find(found => found !== undefined);
            if (binding === undefined) throw new Error(`the Inspector shows no ${typeName}.${key}`);
            return binding.drawer.widgets[FIRST_WIDGET];
        }

        function shownField(typeName: string, key: string): boolean {
            return [...app.world.resources.getOrCreate(EditorAppFieldForms).forms].some(form => form.bindingOf(typeName, key) !== undefined);
        }

        test("selecting a node shows its unlinked inputs in the Inspector, and editing one sets that input's value", async () => {
            await opened();
            await click(headerPoint("add"));
            expect([shownField("blueprint.node.add", "a"), shownField("blueprint.node.add", "b"), shownField("blueprint.node.add", "value")]).toEqual([true, true, false]);
            await app.typeAndSubmit(fieldWidget("blueprint.node.add", "b"), LITERAL_TEXT);
            await app.settled();
            expect(app.canvas.editor.document!.nodes.find(node => node.id === "add")!.values).toEqual({a: 2, b: LITERAL_VALUE});
        });

        test("with nothing selected the Inspector lists the graph's variables, and Add Variable, a default, a new name and Remove edit them", async () => {
            await opened();
            const variables = (): readonly (readonly unknown[])[] => app.canvas.editor.document!.variables.map(variable => [variable.name, variable.type, variable.default]);
            await app.click(named("addVariable"));
            await app.settled();
            expect(variables()).toEqual([["amount", "number", 1], [ADDED_VARIABLE, "number", 0]]);
            await app.typeAndSubmit(fieldWidget(ADDED_VARIABLE_FIELDS, "default"), LITERAL_TEXT);
            await app.settled();
            await app.typeAndSubmit(fieldWidget(ADDED_VARIABLE_FIELDS, "name"), RENAMED_VARIABLE);
            await app.settled();
            expect(variables()).toEqual([["amount", "number", 1], [RENAMED_VARIABLE, "number", LITERAL_VALUE]]);
            await app.click(named(`${ADDED_VARIABLE_FIELDS}.remove`));
            await app.settled();
            expect(variables()).toEqual([["amount", "number", 1]]);
        });

        test("Ctrl+S on the canvas writes the graph as canonical text and drops the tab's unsaved marker", async () => {
            await opened(JSON.stringify(JSON.parse(sampleText())));
            const from = headerPoint("tick");
            await drag(from, {x: from.x + DRAG_ACROSS, y: from.y});
            expect(tabTitles().at(-1)).toBe(GRAPH_TAB_TITLE + TAB_DIRTY_MARKER);
            await chord(Key.S, COMMAND);
            const written = app.files.text(GRAPH_PATH)!;
            expect(written).toBe(savedTextOf(written, GRAPH_PATH)!);
            expect(JSON.parse(written).nodes.find((node: {id: string}) => node.id === "tick").at).toEqual(nodeAt("tick"));
            expect([tabTitles().at(-1), app.canvas.editor.dirty]).toEqual([GRAPH_TAB_TITLE, false]);
        });

        test("a problem on a node marks it and shows in its tooltip and details, and a graph problem shows in the status line", async () => {
            app = new BlueprintViewTestWorld(new MemoryPlatform(), backend);
            app.problems = [NODE_PROBLEM, GRAPH_PROBLEM];
            await app.open(GRAPH_PATH, sampleText());
            const look = editorAppLookOf(app.world).blueprint, problem = `${NODE_PROBLEM.subject}: ${NODE_PROBLEM.message}`;
            const root = named("blueprintNode.print");
            expect(app.component(root, UiTooltip).text.includes(problem)).toBe(true);
            const header = app.component(childrenOf(root)[HEADER_PART], UiBox).background, overlay = app.component(app.entity("blueprintOverlay"), UiLines);
            const outlined = [...overlay.colors.subarray(0, overlay.count)].includes(look.problem);
            expect(look.outlinesOrNone === undefined ? header === look.problem : outlined).toBe(true);
            expect(app.component(app.entity("blueprintStatus"), UiText).text.includes(GRAPH_PROBLEM.message)).toBe(true);
            await click(headerPoint("print"));
            const texts: string[] = [];
            new EntityQuery(app.world, [UiText]).stream({read: {text: UiText}}).forEach(({text}) => texts.push(text.text));
            expect(texts.includes(problem)).toBe(true);
        });

        test("picking the scene tab shows the Scene view again, and picking the graph's tab comes back to the graph", async () => {
            await opened();
            await pressTab(SCENE_TAB);
            expect([shown("blueprintView"), shown("sceneView"), app.project.blueprints.active]).toEqual([false, true, undefined]);
            await pressTab(tabTitles().length - 1);
            expect([shown("blueprintView"), shown("sceneView"), app.project.blueprints.active?.path]).toEqual([true, false, GRAPH_PATH]);
        });
    });
}
