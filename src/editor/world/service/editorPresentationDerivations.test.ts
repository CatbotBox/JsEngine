import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {createSystems} from "../../../engine/core";
import type {Entity, System, SystemCtor, World} from "../../../engine/core";
import {ScreenSize} from "../../../engine/rendering/screenSize";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../../engine/scene";
import {UI_BUTTON_SYSTEMS} from "../../../engine/ui/controls/uiButtonSystems";
import {UiButtonSystem} from "../../../engine/ui/controls/uiButtonSystem";
import {colorFieldLeadingColumns} from "../../../engine/ui/fields/uiColorFieldColumns";
import {UI_COLOR_FIELD_SYSTEMS} from "../../../engine/ui/fields/uiColorFieldSystems";
import {colorFieldThemeOf} from "../../../engine/ui/fields/uiColorFieldTheme";
import {UI_INPUT_SYSTEMS} from "../../../engine/ui/input/uiInputSystems";
import {UiBox} from "../../../engine/ui/node/uiBox";
import {UI_DRAW_FLOATS, UI_DRAW_TEXT, UI_DRAW_Y, UiDrawList} from "../../../engine/ui/node/uiDrawList";
import {UiDrawListSystem} from "../../../engine/ui/node/uiDrawListSystem";
import {uiTextMetricsOf} from "../../../engine/ui/node/uiLayoutHooks";
import {UiText} from "../../../engine/ui/node/uiText";
import {UI_BORDER_STYLES} from "../../../engine/ui/layout/flexStyle";
import {UI_TEXT_AREA_SYSTEMS} from "../../../engine/ui/textArea/uiTextAreaSystems";
import {ask, byName, childrenOf, disposeEditorWorlds, editorWorld, FRAME_INTERVAL_MS} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

interface DrawnTextRow {
    readonly y: number;
    readonly glyphs: string;
}

const PANEL_PREFAB = "prefabs/panel.prefab.json";
const PANEL_SCENE = "scenes/panel.scene.json";
const MOVED_X = 2;
const FRAMES_BETWEEN_SAVES = 4;
const DRIVEN_BY_THE_TEST = false;
const BORDERED = UI_BORDER_STYLES.single;
const NO_LEADING_COLUMNS = 0;
const COLOR_FIELD_LABEL = "Tint";
const AREA_LINES = ["ab", "cd"];
const AREA_ROWS = AREA_LINES.length;
const AREA_WIDTH = 10;
const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const CAMERA_NAME = "Camera";
const WIDGET_NAME = "Widget";
const ONLY_THE_MOVE = ["/UiOffset.x"];
const NO_OVERRIDES: readonly string[] = [];
const NO_EDITED_SCENES: readonly number[] = [];

const PANEL_TEXT = JSON.stringify({
    format: SCENE_DOCUMENT_FORMAT,
    version: SCENE_DOCUMENT_VERSION,
    entities: [
        {id: 1, name: "Panel", enabled: true, components: {UiLayout: {}, UiOffset: {x: 1, y: 1}}},
        {id: 2, name: "Button", enabled: true, components: {Parent: {entity: 1}, UiButton: {border: BORDERED}, UiText: {text: "GO"}}},
    ],
});

const COLOR_FIELD_COMPONENTS = {UiColorField: {value: "#ff0000"}, UiText: {text: COLOR_FIELD_LABEL}};

const TEXT_AREA_COMPONENTS = {
    UiTextArea: {},
    UiTextField: {text: AREA_LINES.join("\n")},
    UiSize: {widthMode: "fixed", width: AREA_WIDTH, heightMode: "fixed", height: AREA_ROWS},
};

function widgetPanelText(widgetComponents: Readonly<Record<string, unknown>>): string {
    return JSON.stringify({
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        entities: [
            {id: 1, name: "Panel", enabled: true, components: {UiLayout: {align: "start"}, UiOffset: {x: 0, y: 0}}},
            {id: 2, name: WIDGET_NAME, enabled: true, components: {Parent: {entity: 1}, ...widgetComponents}},
        ],
    });
}

function cameraAndWidgetPanelText(widgetComponents: Readonly<Record<string, unknown>>): string {
    const panel = JSON.parse(widgetPanelText(widgetComponents)) as {entities: unknown[]};
    return JSON.stringify({...panel, entities: [...panel.entities, {id: 3, name: CAMERA_NAME, enabled: true, components: {Camera: {}}}]});
}

afterEach(disposeEditorWorlds);

function buttonWorld(): Harnessed {
    return editorWorld(world => {
        world.getOrCreateSystem(UiButtonSystem);
    }, {drivenFrames: DRIVEN_BY_THE_TEST});
}

function heldWidgetWorld(systems: readonly SystemCtor<System>[]): Harnessed {
    return editorWorld(world => {
        world.getOrCreateSystem(UiDrawListSystem);
        createSystems(world, systems);
    }, {drivenFrames: DRIVEN_BY_THE_TEST, gameplaySystems: systems});
}

function colorFieldWorld(): Harnessed {
    return heldWidgetWorld([...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_COLOR_FIELD_SYSTEMS]);
}

function textAreaWorld(): Harnessed {
    return heldWidgetWorld([...UI_INPUT_SYSTEMS, ...UI_TEXT_AREA_SYSTEMS]);
}

function frames(harnessed: Harnessed, count: number): void {
    for (let frame = 0; frame < count; frame++) harnessed.frameAfter(FRAME_INTERVAL_MS);
}

function borderOf(harnessed: Harnessed, entity: Entity): string | undefined {
    return harnessed.world.entityManager.getComponent<UiBox>(entity, UiBox)?.border;
}

function leadingColumnsOf(harnessed: Harnessed, entity: Entity): number | undefined {
    return harnessed.world.entityManager.getComponent<UiText>(entity, UiText)?.leadingColumns;
}

function colorFieldLeadingColumnsIn(world: World): number {
    return colorFieldLeadingColumns(colorFieldThemeOf(world), COLOR_FIELD_LABEL, uiTextMetricsOf(world));
}

function drawnTextRows(world: World): DrawnTextRow[] {
    const list = world.resources.get(UiDrawList);
    const rows: DrawnTextRow[] = [];
    for (let command = 0; command < list.count; command++) {
        const start = list.glyphStarts[command], count = list.glyphCounts[command];
        if (list.kinds[command] !== UI_DRAW_TEXT || count === 0) continue;
        rows.push({y: list.geometry[command * UI_DRAW_FLOATS + UI_DRAW_Y], glyphs: String.fromCodePoint(...list.glyphs.subarray(start, start + count))});
    }
    return rows;
}

async function entityNamed(harnessed: Harnessed, name: string): Promise<Entity> {
    const found = byName((await ask(harnessed, {op: "listEntities"})).entities, name);
    if (found === undefined) throw new Error(`no entity named ${name}`);
    return found.entity;
}

async function savedText(harnessed: Harnessed, sceneText: string): Promise<string> {
    const loaded = await ask(harnessed, {op: "loadScene", sceneText, path: PANEL_SCENE});
    return (await ask(harnessed, {op: "saveScene", scene: {id: loaded.sceneId, path: PANEL_SCENE}})).sceneText;
}

async function savedAfterFrames(harnessed: Harnessed, sceneText: string, beforeFrames: (harnessed: Harnessed) => Promise<void> = async () => undefined): Promise<string> {
    const loaded = await ask(harnessed, {op: "loadScene", sceneText, path: PANEL_SCENE});
    await beforeFrames(harnessed);
    frames(harnessed, FRAMES_BETWEEN_SAVES);
    expect((await ask(harnessed, {op: "listEntities"})).editedSceneIds).toEqual(NO_EDITED_SCENES);
    return (await ask(harnessed, {op: "saveScene", scene: {id: loaded.sceneId, path: PANEL_SCENE}})).sceneText;
}

async function prefabOverridesAfterMoveAndRevert(harnessed: Harnessed, documentText: string): Promise<{readonly moved: readonly string[], readonly reverted: readonly string[], readonly widget: Entity}> {
    const root = (await ask(harnessed, {op: "instantiateEntities", documentText, prefabSourcePath: PANEL_PREFAB})).roots[0];
    const widget = childrenOf(harnessed.world, root)[0];
    frames(harnessed, FRAMES_BETWEEN_SAVES);
    await ask(harnessed, {op: "setField", entity: root, typeName: "UiOffset", key: "x", value: MOVED_X});
    const moved = (await ask(harnessed, {op: "getPrefabOverrides", entity: root})).overrides;
    await ask(harnessed, {op: "revertPrefabInstance", entity: root});
    frames(harnessed, FRAMES_BETWEEN_SAVES);
    const reverted = (await ask(harnessed, {op: "getPrefabOverrides", entity: root})).overrides;
    return {moved, reverted, widget};
}

async function sizeCamera(harnessed: Harnessed): Promise<void> {
    const camera = await entityNamed(harnessed, CAMERA_NAME);
    Object.assign(harnessed.world.entityManager.getComponent<ScreenSize>(camera, ScreenSize)!, {x: SCREEN_WIDTH, y: SCREEN_HEIGHT});
}

describe("presentation derived while editing", () => {
    test("a scene saved straight after loading matches one saved after frames, and saving it again changes nothing", async () => {
        const harnessed = buttonWorld();
        const straight = await savedText(harnessed, PANEL_TEXT);
        const loaded = await ask(harnessed, {op: "loadScene", sceneText: PANEL_TEXT, path: PANEL_SCENE});
        frames(harnessed, FRAMES_BETWEEN_SAVES);
        const afterFrames = (await ask(harnessed, {op: "saveScene", scene: {id: loaded.sceneId, path: PANEL_SCENE}})).sceneText;
        expect(straight).toBe(afterFrames);
        expect(await savedText(harnessed, straight)).toBe(straight);
        expect(straight.includes(`"border": "${BORDERED}"`)).toBe(true);
    });

    test("a prefab instance holding a themed button lists only real edits as overrides, and reverting keeps the button's look", async () => {
        const harnessed = buttonWorld();
        const root = (await ask(harnessed, {op: "instantiateEntities", documentText: PANEL_TEXT, prefabSourcePath: PANEL_PREFAB})).roots[0];
        const button = childrenOf(harnessed.world, root)[0];
        frames(harnessed, FRAMES_BETWEEN_SAVES);
        expect(borderOf(harnessed, button)).toBe(BORDERED);

        await ask(harnessed, {op: "setField", entity: root, typeName: "UiOffset", key: "x", value: MOVED_X});
        expect((await ask(harnessed, {op: "getPrefabOverrides", entity: root})).overrides).toEqual(["/UiOffset.x"]);

        await ask(harnessed, {op: "revertPrefabInstance", entity: root});
        frames(harnessed, FRAMES_BETWEEN_SAVES);
        expect([(await ask(harnessed, {op: "getPrefabOverrides", entity: root})).overrides, borderOf(harnessed, button)]).toEqual([[], BORDERED]);
        expect(byName((await ask(harnessed, {op: "listEntities"})).entities, "Button")?.entity).toBe(button);
    });

    test("a colour field leaves room for its swatch and hex while its input system is held, and its scene saves the same straight after loading, after frames and again", async () => {
        const harnessed = colorFieldWorld();
        const sceneText = widgetPanelText(COLOR_FIELD_COMPONENTS);
        const straight = await savedText(harnessed, sceneText);
        const afterFrames = await savedAfterFrames(harnessed, sceneText);
        const field = await entityNamed(harnessed, WIDGET_NAME);
        const expected = colorFieldLeadingColumnsIn(harnessed.world);
        expect(expected).toBeGreaterThan(NO_LEADING_COLUMNS);
        expect(leadingColumnsOf(harnessed, field)).toBe(expected);
        expect(straight).toBe(afterFrames);
        expect(await savedText(harnessed, straight)).toBe(straight);
    });

    test("a prefab instance holding a colour field lists only real edits as overrides, and reverting keeps the field's swatch columns", async () => {
        const harnessed = colorFieldWorld();
        const {moved, reverted, widget} = await prefabOverridesAfterMoveAndRevert(harnessed, widgetPanelText(COLOR_FIELD_COMPONENTS));
        expect([moved, reverted, leadingColumnsOf(harnessed, widget)]).toEqual([ONLY_THE_MOVE, NO_OVERRIDES, colorFieldLeadingColumnsIn(harnessed.world)]);
    });

    test("a text area draws its lines while its input system is held, and its scene saves the same straight after loading, after frames and again", async () => {
        const harnessed = textAreaWorld();
        const sceneText = cameraAndWidgetPanelText(TEXT_AREA_COMPONENTS);
        const straight = await savedText(harnessed, sceneText);
        const afterFrames = await savedAfterFrames(harnessed, sceneText, sizeCamera);
        expect(drawnTextRows(harnessed.world)).toEqual(AREA_LINES.map((glyphs, y) => ({y, glyphs})));
        expect(straight).toBe(afterFrames);
        expect(await savedText(harnessed, straight)).toBe(straight);
    });

    test("a prefab instance holding a text area lists only real edits as overrides", async () => {
        const harnessed = textAreaWorld();
        const {moved, reverted} = await prefabOverridesAfterMoveAndRevert(harnessed, widgetPanelText(TEXT_AREA_COMPONENTS));
        expect([moved, reverted]).toEqual([ONLY_THE_MOVE, NO_OVERRIDES]);
    });
});
