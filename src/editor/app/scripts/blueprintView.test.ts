import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {EntityQuery, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import type {Modifiers} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {Children} from "@jsengine/engine/translation";
import {UiBox, UiOffset, UiPicker, UiPickerState, UiRect, UiScale, UiTabs, UiTabsState, UiText, UiToggle, UiTooltip, UiTreeIndex} from "@jsengine/engine/ui";
import {UI_LINE_FLOATS, UI_LINE_X0, UI_LINE_Y0, UiLines} from "@jsengine/engine/ui/lines";
import type {EditorBlueprintNodeTrace, EditorBlueprintTraceEvent, EditorMode, SetBlueprintDebugRequest} from "../../editorProtocol";
import {REPLAY_BADGES, REPLAY_TEXTS, UNZOOMED} from "../../model/blueprints";
import type {BlueprintPoint, BlueprintReportPinDirection} from "../../model/blueprints";
import {savedTextOf} from "../../model/blueprints/blueprintFileAccess";
import {GRAPH_PATH, sampleText, TEST_PALETTE} from "../../model/blueprints/blueprintTestGraph";
import {TAB_DIRTY_MARKER} from "../../model/sceneTabs";
import {BREAKPOINT_KEY, breakpointTypeName, TRACE_TARGET_KEY} from "./blueprintDebugDetails";
import {sectionName} from "./blueprintDetailsSections";
import {VARIABLES_SECTION_KEY} from "./blueprintGraphDetails";
import {PAUSED_AT_PREFIX, TRACING_PREFIX} from "./blueprintDebugging";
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
const CUSTOM_EVENT_TITLE = "Custom Event";
const LITERAL_TEXT = "5";
const LITERAL_VALUE = 5;
const NODE_PROBLEM = {nodeId: "print", subject: "print.value", message: "needs a link or a value"};
const NODE_PROBLEM_TEXT = "value: needs a link or a value";
const GRAPH_PROBLEM = {subject: "settings.after[0]", message: "no system is named Motion"};
const GRAPH_PROBLEM_TEXT = "Runs after: no system is named Motion";
const NODE_WARNING = {nodeId: "add", subject: "settings.predicted", message: "reads physics once per frame", severity: "warning" as const};
const NODE_WARNING_TEXT = "warning: predicted: reads physics once per frame";
const PRINT_WARNING = {nodeId: "print", subject: "settings.predicted", message: "also warned", severity: "warning" as const};
const COMMAND = {ctrl: true};
const HEADER_PART = 0;
const TITLE_NAME = "blueprintNode.title";
const BADGE_NAME = "blueprintNode.badge";
const BREAKPOINT_GLYPH_NAME = "blueprintNode.breakpoint";
const VALUE_NAME = "blueprintNode.value";
const GRAPH_NAME = "Mover";
const TRACE_TICK = 12;
const TRACED_ENTITY = 7;
const TRACED_SUM = 3.14159;
const TRACED_SUM_TEXT = "3.142";
const FAR_AWAY = {x: -5000, y: -5000};
const TRACE_TYPE_NAME = "blueprint.debug";
const SELECTED_QUERY = "Selected";
const NO_MARGIN = 0;
const FIRST_WIDGET = 0;
const FIRST_TAB = 0;
const GRAPH_TABS = "blueprintTabs";
const SCENE_TABS = "sceneTabs";
const OTHER_GRAPH_PATH = "blueprints/jumper.blueprint.json";
const OTHER_TAB_TITLE = "jumper.blueprint.json";
const ADDED_VARIABLE = "variable1";
const ADDED_VARIABLE_FIELDS = "blueprint.variable.1";
const RENAMED_VARIABLE = "speed";
const WHEEL_DOWN = -1;
const ONE_STEP = 1;
const TWO_STEPS = 2;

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

        function headerPartsOf(nodeId: string): readonly Entity[] {
            return childrenOf(childrenOf(named(`blueprintNode.${nodeId}`))[HEADER_PART]);
        }

        function nodeTitle(nodeId: string): string {
            return app.component(headerPartsOf(nodeId).find(part => app.world.entityManager.nameOf(part) === TITLE_NAME)!, UiText).text;
        }

        function nodeAt(nodeId: string): readonly number[] {
            return app.canvas.editor.document!.nodes.find(node => node.id === nodeId)!.at;
        }

        function shown(name: string): boolean {
            return app.world.entityManager.isEnabled(app.entity(name));
        }

        function tabTitles(strip = GRAPH_TABS): readonly string[] {
            return app.component(app.entity(strip), UiTabs).titles;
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

        async function pressTab(index: number, button: PointerButton = PointerButton.Left): Promise<void> {
            const rect = app.component(app.component(app.entity(GRAPH_TABS), UiTabsState).titles[index], UiRect);
            const x = rect.x + rect.width * HALF, y = rect.y + rect.height * HALF;
            await app.frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button, x, y, ...NO_MODIFIERS});
            await app.frame({type: "pointerUp", button, x, y, ...NO_MODIFIERS});
            await app.settled();
            await app.frame();
        }

        async function openedSecond(): Promise<void> {
            await app.files.write(OTHER_GRAPH_PATH, sampleText());
            app.project.blueprints.open(OTHER_GRAPH_PATH);
            await app.settled();
            await app.frame();
        }

        test("opening a graph adds its tab to the Blueprint panel's own tabs, keeps the Scene view and its tabs shown and draws every node with its title and wires", async () => {
            await opened();
            const look = editorAppLookOf(app.world).blueprint;
            expect([tabTitles(), app.component(app.entity(GRAPH_TABS), UiTabs).active, tabTitles(SCENE_TABS).includes(GRAPH_TAB_TITLE)]).toEqual([[GRAPH_TAB_TITLE], FIRST_TAB, false]);
            expect([shown("blueprintView"), shown("blueprintEmpty"), shown("sceneView"), shown("blueprintDetails")]).toEqual([true, false, true, true]);
            expect(["tick", "print", "add", "amount"].map(nodeTitle)).toEqual(["event.tick", "debug.print", "math.add", "variable.get"]);
            const lines = app.component(app.entity("blueprintNodes"), UiLines);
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

        test("the wheel over the canvas zooms about the pointer, Ctrl+-, Ctrl+= and Ctrl+0 step the zoom, and the window look scales the node and overlay layers", async () => {
            await opened();
            const view = app.canvas.view, steps = app.project.blueprints.look.zoom.steps, unzoomed = steps.indexOf(UNZOOMED);
            const pointer = headerPoint("add"), under = view.toGraph(pointer), layerScale = backend === "pixels" ? steps[unzoomed - ONE_STEP] : UNZOOMED;
            await app.frame({type: "pointerMove", ...onScreen(pointer), ...NO_MODIFIERS}, {type: "wheel", delta: WHEEL_DOWN, ...onScreen(pointer), ...NO_MODIFIERS});
            const held = view.toUi(under), tree = app.world.resources.tryGet(UiTreeIndex)!;
            expect([view.zoom, Math.abs(held.x - pointer.x) <= HALF, Math.abs(held.y - pointer.y) <= HALF]).toEqual([steps[unzoomed - ONE_STEP], true, true]);
            expect([app.component(app.entity("blueprintNodes"), UiScale).scale, app.component(app.entity("blueprintOverlay"), UiScale).scale]).toEqual([layerScale, layerScale]);
            expect(tree.scaleOf(tree.indexOf(named("blueprintNode.add")))).toBeCloseTo(layerScale);
            await chord(Key.Minus, COMMAND);
            expect(view.zoom).toBe(steps[unzoomed - TWO_STEPS]);
            await chord(Key.Equal, COMMAND);
            expect(view.zoom).toBe(steps[unzoomed - ONE_STEP]);
            await chord(Key.Num0, COMMAND);
            expect([view.zoom, app.component(app.entity("blueprintNodes"), UiScale).scale]).toEqual([UNZOOMED, UNZOOMED]);
        });

        test("zoomed out, a pin drag connects the pins drawn there and a header drag moves the node by the pointer's travel in graph units", async () => {
            await opened();
            await chord(Key.Minus, COMMAND);
            const view = app.canvas.view;
            expect(view.zoom).toBeLessThan(UNZOOMED);
            await drag(pinPoint("amount.value", "out"), pinPoint("add.b", "in"));
            expect(app.canvas.editor.document!.links.some(([from, to]) => from === "amount.value" && to === "add.b")).toBe(true);
            const [beforeX, beforeY] = nodeAt("print"), from = headerPoint("print"), scale = view.scale;
            await drag(from, {x: from.x + DRAG_ACROSS, y: from.y + DRAG_DOWN});
            expect(nodeAt("print")).toEqual([beforeX + Math.round(DRAG_ACROSS / scale.x), beforeY + Math.round(DRAG_DOWN / scale.y)]);
        });

        test("a right click on empty canvas opens the node palette at the pointer, and choosing an entry adds that node", async () => {
            await opened();
            const size = app.project.blueprints.placement.size;
            await click({x: size.width - EMPTY_SPOT_INSET, y: size.height - EMPTY_SPOT_INSET}, PointerButton.Right);
            const palette = app.entity("blueprintPalette");
            const items = app.component(palette, UiPicker).items, labelsListed = (listing: string) => items.filter(item => item.listing === listing).map(item => item.label);
            expect([labelsListed("browsing"), labelsListed("searching")]).toEqual([["Events ▸", "Debug ▸", "Math ▸", "Entities ▸", "Variables ▸"], [CUSTOM_EVENT_TITLE, ...TEST_PALETTE.map(entry => entry.title)]]);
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

        test("with nothing selected the Inspector lists the graph's variables, and the Variables section's Add, a default, a new name and the item's remove button edit them", async () => {
            await opened();
            const variables = (): readonly (readonly unknown[])[] => app.canvas.editor.document!.variables.map(variable => [variable.name, variable.type, variable.default]);
            await app.click(named(`${sectionName(VARIABLES_SECTION_KEY)}.add`));
            await app.settled();
            expect(variables()).toEqual([["amount", "number", 1], [ADDED_VARIABLE, "number", 0]]);
            await app.typeAndSubmit(fieldWidget(ADDED_VARIABLE_FIELDS, "default"), LITERAL_TEXT);
            await app.settled();
            await app.typeAndSubmit(fieldWidget(ADDED_VARIABLE_FIELDS, "name"), RENAMED_VARIABLE);
            await app.settled();
            expect(variables()).toEqual([["amount", "number", 1], [RENAMED_VARIABLE, "number", LITERAL_VALUE]]);
            expect(app.component(named(`${ADDED_VARIABLE_FIELDS}.item.text`), UiText).text).toBe(RENAMED_VARIABLE);
            await app.click(named(`${ADDED_VARIABLE_FIELDS}.item.button`));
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

        test("a problem on a node marks it and shows in its tooltip and details, and a graph problem shows in the status line, each naming its input or setting instead of its path in the file", async () => {
            app = new BlueprintViewTestWorld(new MemoryPlatform(), backend);
            app.problems = [NODE_PROBLEM, GRAPH_PROBLEM];
            await app.open(GRAPH_PATH, sampleText());
            const look = editorAppLookOf(app.world).blueprint, problem = NODE_PROBLEM_TEXT;
            const root = named("blueprintNode.print");
            expect(app.component(root, UiTooltip).text.includes(problem)).toBe(true);
            const header = app.component(childrenOf(root)[HEADER_PART], UiBox).background, overlay = app.component(app.entity("blueprintOverlay"), UiLines);
            const outlined = [...overlay.colors.subarray(0, overlay.count)].includes(look.problem);
            expect(look.outlinesOrNone === undefined ? header === look.problem : outlined).toBe(true);
            expect(app.component(app.entity("blueprintStatus"), UiText).text.includes(GRAPH_PROBLEM_TEXT)).toBe(true);
            await click(headerPoint("print"));
            const texts: string[] = [];
            new EntityQuery(app.world, [UiText]).stream({read: {text: UiText}}).forEach(({text}) => texts.push(text.text));
            expect(texts.includes(problem)).toBe(true);
        });

        test("a warning on a node marks it in the warning color with a warning label in its tooltip and details, and a node with an error too is marked as an error", async () => {
            app = new BlueprintViewTestWorld(new MemoryPlatform(), backend);
            app.problems = [NODE_WARNING, PRINT_WARNING, NODE_PROBLEM];
            await app.open(GRAPH_PATH, sampleText());
            const appLook = editorAppLookOf(app.world), look = appLook.blueprint;
            expect(look.warning === look.problem).toBe(false);
            expect(app.component(named("blueprintNode.add"), UiTooltip).text).toBe(NODE_WARNING_TEXT);
            expect(app.component(named("blueprintNode.print"), UiTooltip).text.split("\n")).toEqual(["warning: predicted: also warned", NODE_PROBLEM_TEXT]);
            const headerOf = (nodeId: string): number => app.component(childrenOf(named(`blueprintNode.${nodeId}`))[HEADER_PART], UiBox).background;
            const overlay = app.component(app.entity("blueprintOverlay"), UiLines), outlineColors = new Set(overlay.colors.subarray(0, overlay.count));
            if (look.outlinesOrNone === undefined) expect([headerOf("add"), headerOf("print")]).toEqual([look.warning, look.problem]);
            else expect([outlineColors.has(look.warning), outlineColors.has(look.problem)]).toEqual([true, true]);
            await click(headerPoint("add"));
            const shown: [string, number][] = [];
            new EntityQuery(app.world, [UiText]).stream({read: {text: UiText}}).forEach(({text}) => shown.push([text.text, text.foreground]));
            expect(shown.filter(([text]) => text === NODE_WARNING_TEXT).map(([, color]) => color)).toEqual([appLook.warning]);
        });

        test("in a predicted graph a side-effect node and a spawn node carry a badge in their header that their tooltip and details explain", async () => {
            app = new BlueprintViewTestWorld(new MemoryPlatform(), backend);
            app.replays = new Map([["print", "skipped"], ["add", "spawnsGhost"]]);
            await app.open(GRAPH_PATH, sampleText());
            const badgeOf = (nodeId: string): string | undefined => {
                const badge = headerPartsOf(nodeId).find(part => app.world.entityManager.nameOf(part) === BADGE_NAME);
                return badge === undefined ? undefined : app.component(badge, UiText).text;
            };
            expect([badgeOf("print"), badgeOf("add"), badgeOf("tick")]).toEqual([REPLAY_BADGES.skipped, REPLAY_BADGES.spawnsGhost, undefined]);
            expect([app.component(named("blueprintNode.print"), UiTooltip).text, app.component(named("blueprintNode.add"), UiTooltip).text]).toEqual([REPLAY_TEXTS.skipped, REPLAY_TEXTS.spawnsGhost]);
            await click(headerPoint("print"));
            const texts: string[] = [];
            new EntityQuery(app.world, [UiText]).stream({read: {text: UiText}}).forEach(({text}) => texts.push(text.text));
            expect(texts.includes(REPLAY_TEXTS.skipped)).toBe(true);
        });

        test("picking a graph's tab shows that graph, a middle click closes it, and with no graph left the panel says how to open one while the Scene view stays", async () => {
            await opened();
            await openedSecond();
            expect([tabTitles(), app.project.blueprints.active?.path]).toEqual([[GRAPH_TAB_TITLE, OTHER_TAB_TITLE], OTHER_GRAPH_PATH]);
            await pressTab(FIRST_TAB);
            expect([app.component(app.entity(GRAPH_TABS), UiTabs).active, app.project.blueprints.active?.path]).toEqual([FIRST_TAB, GRAPH_PATH]);
            await pressTab(FIRST_TAB, PointerButton.Middle);
            expect([tabTitles(), app.project.blueprints.active?.path]).toEqual([[OTHER_TAB_TITLE], OTHER_GRAPH_PATH]);
            await pressTab(FIRST_TAB, PointerButton.Middle);
            expect([tabTitles(), app.project.blueprints.active, shown("blueprintView"), shown("blueprintEmpty"), shown("sceneView")]).toEqual([[], undefined, false, true, true]);
        });

        function traceOf(nodes: readonly EditorBlueprintNodeTrace[], hitBreakpoint?: string): EditorBlueprintTraceEvent {
            return {kind: "blueprintTrace", graph: GRAPH_NAME, tick: TRACE_TICK, entity: TRACED_ENTITY, nodes, ...(hitBreakpoint === undefined ? {} : {hitBreakpoint})};
        }

        async function worldIn(mode: EditorMode, ...traces: readonly EditorBlueprintTraceEvent[]): Promise<void> {
            app.project.receive({kind: "modeChanged", mode, gameplayTicks: TRACE_TICK});
            for (const trace of traces) app.project.receive(trace);
            await app.frame();
            await app.settled();
        }

        function textsNamed(name: string): readonly string[] {
            const texts: string[] = [];
            new EntityQuery(app.world, [UiText]).stream({read: {text: UiText}}, {includeEntity: true}).forEach(({entity, text}) => {
                if (app.world.entityManager.nameOf(entity) === name) texts.push(text.text);
            });
            return texts;
        }

        function statusText(): string {
            return app.component(app.entity("blueprintStatus"), UiText).text;
        }

        function debugRequests(): readonly SetBlueprintDebugRequest[] {
            return app.worldSession!.requests.filter((request): request is SetBlueprintDebugRequest => request.op === "setBlueprintDebug");
        }

        function overlayColorsNear(nodeId: string, margin: number): readonly number[] {
            const box = boxes().get(nodeId)!, overlay = app.component(app.entity("blueprintOverlay"), UiLines), colors: number[] = [];
            for (let index = 0; index < overlay.count; index++) {
                const x = overlay.points[index * UI_LINE_FLOATS + UI_LINE_X0], y = overlay.points[index * UI_LINE_FLOATS + UI_LINE_Y0];
                if (x >= box.left - margin && x <= box.left + box.width + margin && y >= box.top - margin && y <= box.top + box.height + margin) colors.push(overlay.colors[index]);
            }
            return colors;
        }

        function marked(nodeId: string, color: number): boolean {
            const outlines = editorAppLookOf(app.world).blueprint.outlinesOrNone;
            if (outlines === undefined) return app.component(childrenOf(named(`blueprintNode.${nodeId}`))[HEADER_PART], UiBox).background === color;
            return overlayColorsNear(nodeId, outlines.gap + outlines.thickness).includes(color);
        }

        function breakpointShown(nodeId: string): boolean {
            const look = editorAppLookOf(app.world).blueprint;
            if (look.debug.breakpointMarkerOrNone === undefined) return headerPartsOf(nodeId).some(part => app.world.entityManager.nameOf(part) === BREAKPOINT_GLYPH_NAME);
            return overlayColorsNear(nodeId, NO_MARGIN).includes(look.debug.breakpoint);
        }

        test("a shown graph is watched for the world, and in Play its trace shows each output's last value, lights the wires of nodes that ran this tick and dims the rest", async () => {
            await opened();
            const look = editorAppLookOf(app.world).blueprint;
            expect(debugRequests()).toEqual([{op: "setBlueprintDebug", graph: GRAPH_NAME, entity: null, breakpoints: []}]);
            await worldIn("play", traceOf([{id: "tick", runs: 1, values: {}}, {id: "print", runs: 1, values: {}}, {id: "add", runs: 0, values: {value: TRACED_SUM}}]));
            const wiresFrom = (reference: string): readonly (readonly number[])[] => {
                const lines = app.component(app.entity("blueprintNodes"), UiLines);
                return segmentsFrom(lines, pinPoint(reference, "out")).map(index => [lines.colors[index], lines.thicknesses[index]]);
            };
            expect(textsNamed(VALUE_NAME)).toEqual([TRACED_SUM_TEXT]);
            expect(wiresFrom("tick.then")).toEqual([[look.wires.exec, look.wires.execThickness + look.debug.litWireExtraThickness]]);
            expect(wiresFrom("add.value")).toEqual([[look.wires.byType.number, look.wires.dataThickness + look.debug.litWireExtraThickness]]);
            expect([marked("add", look.debug.ran), marked("amount", look.debug.ran), statusText().startsWith(TRACING_PREFIX)]).toEqual([true, false, true]);
            await worldIn("play", traceOf([{id: "tick", runs: 1, values: {}}]));
            expect([textsNamed(VALUE_NAME), wiresFrom("add.value").map(([color]) => color)]).toEqual([[], [look.debug.unlitWire]]);
            await worldIn("edit");
            expect([wiresFrom("add.value").map(([color]) => color), statusText().startsWith(TRACING_PREFIX)]).toEqual([[look.wires.byType.number], false]);
        });

        test("F9 on a selected node puts a breakpoint on it and sends it to the world, and the Breakpoint checkbox in its Debugging section takes it off again", async () => {
            await opened();
            await click(headerPoint("print"));
            const breakpointChecked = (): boolean => app.component(fieldWidget(breakpointTypeName("print"), BREAKPOINT_KEY), UiToggle).on;
            expect(breakpointChecked()).toBe(false);
            await chord(Key.F9, NO_MODIFIERS);
            expect([debugRequests().at(-1)?.breakpoints, breakpointShown("print"), breakpointShown("add")]).toEqual([["print"], true, false]);
            expect(breakpointChecked()).toBe(true);
            await app.click(fieldWidget(breakpointTypeName("print"), BREAKPOINT_KEY));
            await app.settled();
            expect([debugRequests().at(-1)?.breakpoints, breakpointShown("print")]).toEqual([[], false]);
        });

        test("a breakpoint hit in the shown graph marks its node, frames it and says where play paused, until play goes on", async () => {
            await opened();
            const look = editorAppLookOf(app.world).blueprint;
            await app.project.blueprints.debug.watch.toggleBreakpoints(GRAPH_PATH, ["print"]);
            app.canvas.view.setOrigin(FAR_AWAY);
            await worldIn("paused", traceOf([{id: "tick", runs: 1, values: {}}, {id: "print", runs: 1, values: {}}], "print"));
            const box = boxes().get("print")!, size = app.project.blueprints.placement.size;
            expect(Math.abs(box.left + box.width * HALF - size.width * HALF)).toBeLessThan(look.placementStep + SAME_POINT);
            expect([marked("print", look.debug.hit), statusText().startsWith(`${PAUSED_AT_PREFIX}debug.print`)]).toEqual([true, true]);
            await worldIn("play");
            expect([marked("print", look.debug.hit), statusText().startsWith(PAUSED_AT_PREFIX)]).toEqual([false, false]);
        });

        test("revealing a node from elsewhere shows its graph again with that node selected and framed", async () => {
            await opened();
            await openedSecond();
            app.project.blueprints.reveal(GRAPH_PATH, "add");
            await app.settled();
            await app.frame();
            const box = boxes().get("add")!, size = app.project.blueprints.placement.size;
            expect([app.project.blueprints.active?.path, app.canvas.editor.selection.nodes]).toEqual([GRAPH_PATH, ["add"]]);
            expect(Math.abs(box.left + box.width * HALF - size.width * HALF)).toBeLessThan(editorAppLookOf(app.world).blueprint.placementStep + SAME_POINT);
        });

        test("with nothing selected the details pick which entity is traced, and Selected entity is kept for the graph", async () => {
            await opened();
            await app.pickFrom(fieldWidget(TRACE_TYPE_NAME, TRACE_TARGET_KEY), SELECTED_QUERY);
            await app.settled();
            expect(app.project.blueprints.debug.watch.targetOf(GRAPH_PATH)).toBe("selected");
        });
    });
}
