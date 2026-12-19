import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {EntityQuery, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import type {Modifiers} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {NOT_IN_TREE, UiBox, UiFocus, UiPicker, UiPickerState, UiRect, UiText, UiTooltip, UiTreeIndex} from "@jsengine/engine/ui";
import {UiLines} from "@jsengine/engine/ui/lines";
import {Children} from "@jsengine/engine/translation";
import type {EditorAssetTypeDescription} from "../../editorProtocol";
import {blueprintProblemText} from "../../model/blueprints";
import type {BlueprintPaletteEntry, BlueprintReportProblem} from "../../model/blueprints";
import {GRAPH_PATH, picksText, TEST_PALETTE, TEST_PINS} from "../../model/blueprints/blueprintTestGraph";
import {EditorAppBlueprintLiteral, EditorAppBlueprintLiterals, EditorAppBlueprintSetting} from "./blueprintComponents";
import {nodeBoxesOf} from "./blueprintNodeBoxes";
import {NO_SETTING_TEXT, settingsTypeName} from "./blueprintNodeSettingDetails";
import {BlueprintViewTestWorld} from "./blueprintViewTestHarness";
import {editorAppLookOf} from "./editorAppLook";
import {isWithinMarked} from "./entityAncestry";
import {EditorAppFieldForms} from "./fieldForms";

const BACKENDS: readonly RenderBackendKind[] = ["cells", "pixels"];
const SOUND_PATH = "sounds/beep.wav";
const SOUND_TYPE: EditorAssetTypeDescription = {name: "audioClip", fileSuffixes: [".wav"], builtInPaths: [], dataAsset: false};
const UNSCALED = 1;
const ONE_STEP = 1;
const FIRST_WIDGET = 0;
const HAS_PALETTE: readonly BlueprintPaletteEntry[] = [
    ...TEST_PALETTE,
    {title: "Has Health", category: "Entities", type: "entity.hasComponent", values: {component: "Health"}, pins: TEST_PINS["entity.hasComponent"]},
    {title: "Has Velocity", category: "Entities", type: "entity.hasComponent", values: {component: "Velocity"}, pins: TEST_PINS["entity.hasComponent"]},
];
const AXIS_TYPE = "input.actionInputAxis";
const AXIS_ACTIONS = ["jump", "duck"];
const AXIS_NODE_AT = [240, 320];
const AXIS_PALETTE: readonly BlueprintPaletteEntry[] = [
    ...HAS_PALETTE,
    ...AXIS_ACTIONS.map(positive => ({title: `Action Input Axis ${positive}`, category: "Input", type: AXIS_TYPE, values: {positive}, pins: [], choices: {negative: AXIS_ACTIONS}})),
];

const TAG_PALETTE: readonly BlueprintPaletteEntry[] = [
    ...HAS_PALETTE,
    {title: "Has Tag", category: "Entities", type: "entity.hasComponent", values: {component: "Tag"}, pins: TEST_PINS["entity.hasComponent"].filter(pin => pin.direction === "in")},
];
const HAS_LINK = ["has.has", "draw.visible"];
const AXIS_PROBLEM: BlueprintReportProblem = {nodeId: "axis", subject: "axis.negative", message: "needs a negative action"};
const COMMAND: Partial<Modifiers> = {ctrl: true};
const HEADER_PART = 0;
const NO_PROBLEMS: readonly BlueprintReportProblem[] = [];

type SettingPicking = "onTheNode" | "inTheInspector";

interface SettingPick {
    readonly palette: readonly BlueprintPaletteEntry[];
    readonly text: string;
    readonly nodeId: string;
    readonly setting: string;
    readonly choice: string;
}

function axisText(): string {
    const document = JSON.parse(picksText());
    return JSON.stringify({...document, nodes: [...document.nodes, {id: "axis", type: AXIS_TYPE, at: AXIS_NODE_AT, values: {positive: "duck"}}]});
}

function linkedHasText(): string {
    const document = JSON.parse(picksText());
    return JSON.stringify({...document, links: [...document.links, HAS_LINK]});
}

const AXIS_NEGATIVE_PICK: SettingPick = {palette: AXIS_PALETTE, text: axisText(), nodeId: "axis", setting: "negative", choice: "jump"};
const HAS_TAG_PICK: SettingPick = {palette: TAG_PALETTE, text: linkedHasText(), nodeId: "has", setting: "component", choice: "Tag"};

for (const backend of BACKENDS) {
    describe(`blueprint asset and entity inputs picked on their nodes and in the Inspector in the ${backend} look`, () => {
        let app: BlueprintViewTestWorld;
        const apps: BlueprintViewTestWorld[] = [];

        afterEach(() => apps.splice(0).forEach(each => each.dispose()));

        async function opened(palette: readonly BlueprintPaletteEntry[] = HAS_PALETTE, text: string = picksText(), problems: readonly BlueprintReportProblem[] = NO_PROBLEMS): Promise<BlueprintViewTestWorld> {
            app = new BlueprintViewTestWorld(new MemoryPlatform(), backend);
            apps.push(app);
            app.palette = palette;
            app.problems = problems;
            app.editorWorld.assetTypes.push(SOUND_TYPE);
            await app.files.write(SOUND_PATH, "");
            await app.open(GRAPH_PATH, text);
            return app;
        }

        function entitiesWith(predicate: (entity: Entity) => boolean): Entity[] {
            const found: Entity[] = [];
            new EntityQuery(app.world, [UiRect]).stream({}, {includeEntity: true}).forEach(({entity}) => {
                if (predicate(entity)) found.push(entity);
            });
            return found;
        }

        function literal(nodeId: string, pin: string): Entity {
            const entityManager = app.world.entityManager;
            const [found] = entitiesWith(entity => {
                const marker = entityManager.getComponent<EditorAppBlueprintLiteral>(entity, EditorAppBlueprintLiteral);
                return marker?.node === nodeId && marker.pin === pin;
            });
            if (found === undefined) throw new Error(`node ${nodeId} shows no value for ${pin}`);
            return found;
        }

        function pickers(): Entity[] {
            return entitiesWith(entity => app.world.entityManager.hasComponent(entity, UiPicker) && isWithinMarked(app.world, entity, EditorAppBlueprintLiterals));
        }

        function openPicker(): Entity {
            const [picker] = pickers();
            if (picker === undefined || app.component(picker, UiPickerState).popup === NULL_ENTITY) throw new Error("no pick is open on a node");
            return picker;
        }

        function fieldWidget(typeName: string, key: string): Entity {
            const forms = [...app.world.resources.getOrCreate(EditorAppFieldForms).forms];
            const binding = forms.map(form => form.bindingOf(typeName, key)).find(found => found !== undefined);
            if (binding === undefined) throw new Error(`the Inspector shows no ${typeName}.${key}`);
            return binding.drawer.widgets[FIRST_WIDGET];
        }

        async function clickAt(x: number, y: number): Promise<void> {
            await app.frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
            await app.frame({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
            await app.settled();
        }

        async function clickValue(nodeId: string, pin: string): Promise<void> {
            await clickEntity(literal(nodeId, pin));
        }

        function setting(nodeId: string, name: string): Entity {
            const entityManager = app.world.entityManager;
            const [found] = entitiesWith(entity => {
                const marker = entityManager.getComponent<EditorAppBlueprintSetting>(entity, EditorAppBlueprintSetting);
                return marker?.node === nodeId && marker.setting === name;
            });
            if (found === undefined) throw new Error(`node ${nodeId} shows no picker for its ${name} setting`);
            return found;
        }

        function settingText(nodeId: string, name: string): string {
            return app.component(setting(nodeId, name), UiText).text;
        }

        async function clickEntity(entity: Entity): Promise<void> {
            const tree = app.world.resources.getOrCreate(UiTreeIndex), node = tree.indexOf(entity), rect = app.component(entity, UiRect);
            const scale = node === NOT_IN_TREE ? UNSCALED : tree.scaleOf(node);
            await clickAt((rect.x + rect.width * HALF) * scale, (rect.y + rect.height * HALF) * scale);
        }

        async function clickSetting(nodeId: string, name: string): Promise<void> {
            await clickEntity(setting(nodeId, name));
        }

        async function undo(): Promise<void> {
            await app.frame({type: "keyDown", key: Key.Z, repeat: false, ...NO_MODIFIERS, ...COMMAND}, {type: "keyUp", key: Key.Z, ...NO_MODIFIERS, ...COMMAND});
            await app.settled();
        }

        function nodeRoot(nodeId: string): Entity {
            const [found] = entitiesWith(entity => app.world.entityManager.nameOf(entity) === `blueprintNode.${nodeId}`);
            if (found === undefined) throw new Error(`the canvas shows no node ${nodeId}`);
            return found;
        }

        async function graphTextAfter(pick: SettingPick, picking: SettingPicking): Promise<string> {
            await opened(pick.palette, pick.text);
            if (picking === "onTheNode") {
                await clickSetting(pick.nodeId, pick.setting);
                await choose(pick.choice);
            } else {
                await clickNodeHeader(pick.nodeId);
                await app.pickFrom(fieldWidget(settingsTypeName(pick.nodeId), pick.setting), pick.choice);
                await app.settled();
            }
            return app.canvas.editor.text!;
        }

        async function clickNodeHeader(nodeId: string): Promise<void> {
            const box = nodeBoxesOf(app.canvas.editor.layout!, app.canvas.view, app.project.blueprints.look.placementStep).get(nodeId)!, canvas = app.project.blueprints.placement.box!;
            await clickAt(canvas.left + box.left + box.width * HALF, canvas.top + box.top + box.header * HALF);
        }

        async function choose(query: string): Promise<void> {
            await app.frame({type: "text", text: query});
            await app.press(Key.Enter);
            await app.settled();
        }

        function document() {
            return app.canvas.editor.document!;
        }

        function selfLinks(): readonly string[] {
            const selves = new Set(document().nodes.filter(node => node.type === "entity.self").map(node => node.id));
            return document().links.filter(([from]) => selves.has(from.split(".")[0])).map(([, to]) => to);
        }

        test("an asset input's value opens a pick over its row offering None and the project's files of its type, and the chosen file is its value in one undo step", async () => {
            await opened();
            expect(app.component(literal("draw", "sound"), UiText).text).toBe("None");
            await clickValue("draw", "sound");
            expect(app.component(openPicker(), UiPicker).items.map(item => item.label)).toEqual(["None", SOUND_PATH]);
            await choose("beep");
            expect([document().nodes.find(node => node.id === "draw")!.values, app.canvas.editor.undo.depth, pickers()]).toEqual([{sound: SOUND_PATH}, ONE_STEP, []]);
            expect(app.component(literal("draw", "sound"), UiText).text).toBe("beep.wav");
        });

        test("Escape closes an entity input's pick without a change and gives the canvas its focus back, and Self links a new Self node", async () => {
            await opened();
            await clickValue("has", "entity");
            expect(app.component(openPicker(), UiPicker).items.map(item => item.label)).toEqual(["None", "Self"]);
            await app.press(Key.Escape);
            await app.settled();
            expect([pickers(), app.canvas.editor.undo.depth, app.world.resources.getOrCreate(UiFocus).focused === app.project.blueprints.placement.canvas]).toEqual([[], 0, true]);
            await clickValue("has", "entity");
            await choose("Self");
            expect([selfLinks(), app.canvas.editor.undo.history.doneOldestFirst, pickers()]).toEqual([["has.entity"], ["Link Self"], []]);
        });

        test("the Inspector picks a node's setting from its palette choices and an entity input's Self", async () => {
            await opened();
            await clickNodeHeader("has");
            const setting = fieldWidget(settingsTypeName("has"), "component");
            expect(app.component(setting, UiText).text).toBe("Health");
            await app.pickFrom(setting, "Velocity");
            await app.settled();
            await app.pickFrom(fieldWidget("blueprint.node.has", "entity"), "Self");
            await app.settled();
            expect([document().nodes.find(node => node.id === "has")!.values, selfLinks(), app.canvas.editor.undo.history.doneOldestFirst]).toEqual([{component: "Velocity"}, ["has.entity"], ["Set Setting", "Link Self"]]);
        });

        test("the Inspector picks a later setting a palette entry leaves open, such as Action Input Axis's negative action, from the choices the entries offer", async () => {
            await opened(AXIS_PALETTE, axisText());
            await clickNodeHeader("axis");
            const negative = fieldWidget(settingsTypeName("axis"), "negative");
            expect(app.component(negative, UiText).text).toBe(NO_SETTING_TEXT);
            await app.pickFrom(negative, "jump");
            await app.settled();
            expect([document().nodes.find(node => node.id === "axis")!.values, app.canvas.editor.undo.history.doneOldestFirst]).toEqual([{positive: "duck", negative: "jump"}, ["Set Setting"]]);
        });

        test("Action Input Axis shows its positive and negative actions as pickers on its node, None while the negative is unset, offering the Inspector's choices, and a pick there is one undo step that Ctrl+Z takes back", async () => {
            await opened(AXIS_PALETTE, axisText());
            const before = app.canvas.editor.text;
            expect([settingText("axis", "positive"), settingText("axis", "negative")]).toEqual(["duck", NO_SETTING_TEXT]);
            await clickSetting("axis", "negative");
            const picker = openPicker();
            expect([app.component(picker, UiPicker).items.map(item => item.label), app.component(picker, UiText).text]).toEqual([AXIS_ACTIONS, NO_SETTING_TEXT]);
            await choose("jump");
            expect([document().nodes.find(node => node.id === "axis")!.values, app.canvas.editor.undo.history.doneOldestFirst, pickers()]).toEqual([{positive: "duck", negative: "jump"}, ["Set Setting"], []]);
            expect(settingText("axis", "negative")).toBe("jump");
            await undo();
            expect([app.canvas.editor.text, settingText("axis", "negative")]).toEqual([before, NO_SETTING_TEXT]);
        });

        test("picking Action Input Axis's negative action on its node leaves the graph just as picking it in the Inspector does", async () => {
            const onTheNode = await graphTextAfter(AXIS_NEGATIVE_PICK, "onTheNode");
            expect(await graphTextAfter(AXIS_NEGATIVE_PICK, "inTheInspector")).toBe(onTheNode);
        });

        test("a setting picked on its node drops the links of the pins the new choice no longer has, just as the Inspector does", async () => {
            const onTheNode = await graphTextAfter(HAS_TAG_PICK, "onTheNode");
            expect(document().links.some(([from, to]) => from === HAS_LINK[0] && to === HAS_LINK[1])).toBe(false);
            expect([document().nodes.find(node => node.id === "has")!.values, app.canvas.editor.undo.depth]).toEqual([{component: "Tag"}, ONE_STEP]);
            await undo();
            expect(document().links.some(([from, to]) => from === HAS_LINK[0] && to === HAS_LINK[1])).toBe(true);
            expect(await graphTextAfter(HAS_TAG_PICK, "inTheInspector")).toBe(onTheNode);
        });

        test("Escape closes a setting's pick on its node without a change and gives the canvas its focus back", async () => {
            await opened(AXIS_PALETTE, axisText());
            await clickSetting("axis", "positive");
            openPicker();
            await app.press(Key.Escape);
            await app.settled();
            expect([pickers(), app.canvas.editor.undo.depth, app.world.resources.getOrCreate(UiFocus).focused === app.project.blueprints.placement.canvas]).toEqual([[], 0, true]);
            expect(settingText("axis", "positive")).toBe("duck");
        });

        test("an Action Input Axis whose negative action is unset still shows its problem on the node while its picker shows None", async () => {
            await opened(AXIS_PALETTE, axisText(), [AXIS_PROBLEM]);
            const look = editorAppLookOf(app.world).blueprint, root = nodeRoot("axis");
            expect(app.component(root, UiTooltip).text.includes(blueprintProblemText(AXIS_PROBLEM, "onItsNode"))).toBe(true);
            const header = app.component(app.world.entityManager.getComponent<Children>(root, Children)!.children[HEADER_PART], UiBox).background;
            const overlay = app.component(app.entity("blueprintOverlay"), UiLines), outlined = [...overlay.colors.subarray(0, overlay.count)].includes(look.problem);
            expect([look.outlinesOrNone === undefined ? header === look.problem : outlined, settingText("axis", "negative")]).toEqual([true, NO_SETTING_TEXT]);
        });
    });
}
