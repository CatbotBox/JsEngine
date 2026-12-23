import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import type {SchemaEntry} from "@jsengine/engine/scene";
import {UI_BUTTON_SYSTEMS, UI_INPUT_SYSTEMS, UiInteractable, UiOffset, UiSize, UiText, UiTreeIndex, UiWorldView} from "@jsengine/engine/ui";
import {UiLines} from "@jsengine/engine/ui/lines";
import type {EditorUiBox} from "../../editorProtocol";
import {editorSessionOf} from "../../model/editorSession";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {FakeUiWorld} from "../../model/fakeUiWorld";
import {UI_VIEW_ZOOM_STEP} from "../../model/uiViewZoom";
import {UI_VIEW_ID} from "../../project/dockPanelIds";
import type {ProjectEntry, ProjectFileSystem} from "../../project/projectFileSystem";
import {AppUiTestWorld} from "./appUiTestWorld";
import {loadAppPanel} from "./appPanelLoading";
import {EditorAppUiView, EditorAppUiViewOverlay, EditorAppUiViewScreen, EditorAppUiViewZoom} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppUiViewInputSystem} from "./uiViewInput";
import {EditorAppUiViewOverlaySystem} from "./uiViewOverlay";
import {EditorAppUiViewSystem} from "./uiViewPanel";
import {EditorAppUiViewZoomSystem} from "./uiViewZoomBar";

const PROJECT = {name: "UI fixture", startScene: null};
const NO_ENTRIES: readonly ProjectEntry[] = [];
const FILES = {rootLabel: "fixture", list: () => Promise.resolve(NO_ENTRIES)} as unknown as ProjectFileSystem;
const SCHEMAS: readonly SchemaEntry[] = [
    ...[EditorAppUiView, EditorAppUiViewOverlay, EditorAppUiViewScreen].map((ctor): SchemaEntry => ({kind: "component", ctor, name: ctor.name, fields: []})),
    {kind: "component", ctor: EditorAppUiViewZoom, name: "EditorAppUiViewZoom", fields: [{key: "action", kind: "string", nullable: false}]},
];
const APP_SCREEN_WIDTH = 80;
const APP_SCREEN_HEIGHT = 40;
const GAME_WIDTH_UNITS = 40;
const GAME_HEIGHT_UNITS = 20;
const PROJECT_PIXEL_SCALE = 2;
const WHEEL_IN = 1;
const LARGE_GAME_SCALE = 4;

class UiViewTestWorld extends AppUiTestWorld {
    public readonly project: EditorAppProject;
    public readonly stage: Entity;
    public readonly screen: Entity;
    private readonly entities: ReadonlyMap<string, Entity>;

    public constructor() {
        super(new World({platform: new MemoryPlatform()}));
        createSystems(this.world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, EditorAppUiViewSystem, EditorAppUiViewInputSystem, EditorAppUiViewOverlaySystem, EditorAppUiViewZoomSystem]);
        this.entities = loadAppPanel(this.world, {panelName: "uiPanel", schemas: SCHEMAS, screenWidth: APP_SCREEN_WIDTH, screenHeight: APP_SCREEN_HEIGHT});
        this.stage = this.named("uiView");
        this.screen = this.named("uiViewScreen");
        this.project = this.world.resources.getOrCreate(EditorAppProject);
    }

    public named(name: string): Entity {
        return this.entities.get(name)!;
    }

    public get zoomShown(): readonly [number, string] {
        return [this.component(this.screen, UiWorldView).zoom, this.component(this.named("uiViewActualSize"), UiText).text];
    }
}

const worlds: UiViewTestWorld[] = [];

afterEach(() => {
    for (const world of worlds.splice(0)) world.project.dispose();
});

function box(x: number, y: number, width: number, height: number): EditorUiBox {
    return {x, y, width, height};
}

async function opened(backend: RenderBackendKind = "cells", gameScale = 1) {
    const app = new UiViewTestWorld();
    worlds.push(app);
    const uiWorld = new FakeUiWorld();
    const label = uiWorld.addInspected("label", [{typeName: "UiOffset", fields: {x: 4, y: 2, anchorX: 0, anchorY: 0}}]);
    uiWorld.nodes = [{entity: label, parent: null, rect: box(4, 2, 10, 2), visible: box(4, 2, 10, 2), rootScale: 1, placement: "free", offset: {x: 4, y: 2, anchorX: 0, anchorY: 0}}];
    const session = new FakeProjectWorldSession(backend);
    session.editorSession = editorSessionOf({client: uiWorld.client, events: app.project.workspaceHost.events}, {files: FILES, project: PROJECT}, {sceneFrames: session.sceneViews.frameInfo});
    app.project.session = session;
    app.project.worldChanged("started");
    session.frames.show(GAME_WIDTH_UNITS * gameScale, GAME_HEIGHT_UNITS * gameScale);
    await app.settle();
    const frames = session.sceneViews.framesOf(UI_VIEW_ID)!;
    const painted = (): void => {
        const size = app.component(app.screen, UiSize);
        frames.show(size.width, size.height);
    };
    painted();
    await app.settle();
    painted();
    await app.settle();
    return {app, uiWorld, label, session, frames};
}

describe("the editor app's UI view", () => {
    test("shows the project's UI frames at the Game view's size, centred in the panel", async () => {
        const {app, frames} = await opened();
        expect(app.component(app.screen, UiWorldView).source).toBe(frames);
        const size = app.component(app.screen, UiSize), offset = app.component(app.screen, UiOffset);
        expect([size.widthMode, size.width, size.height]).toEqual(["fixed", GAME_WIDTH_UNITS, GAME_HEIGHT_UNITS]);
        const panel = app.project.uiView.panel!;
        expect([offset.x, offset.y]).toEqual([(panel.width - GAME_WIDTH_UNITS) / 2, (panel.height - GAME_HEIGHT_UNITS) / 2]);
    });

    test("outlines the screen above its picture and below the zoom buttons", async () => {
        const {app} = await opened("pixels");
        const overlay = app.named("uiViewOverlay"), tree = app.world.resources.getOrCreate(UiTreeIndex);
        expect(app.component(overlay, UiLines).count).toBeGreaterThan(0);
        const drawnInOrder = [app.screen, overlay, app.named("uiViewZoomBar")].map(entity => tree.indexOf(entity));
        expect(drawnInOrder).toEqual([...drawnInOrder].sort((left, right) => left - right));
    });

    test("shows the screen at the project's pixel scale", async () => {
        const {app, session} = await opened();
        session.pixelScale = PROJECT_PIXEL_SCALE;
        await app.settle();
        const size = app.component(app.screen, UiSize);
        expect([app.component(app.screen, UiWorldView).pixelScale, size.width, size.height]).toEqual([PROJECT_PIXEL_SCALE, GAME_WIDTH_UNITS * PROJECT_PIXEL_SCALE, GAME_HEIGHT_UNITS * PROJECT_PIXEL_SCALE]);
    });

    test("a click on a node picks it, and a drag moves it by whole units", async () => {
        const {app, uiWorld, label, session} = await opened();
        const stageBox = app.project.uiView.stageBox!, offset = app.component(app.screen, UiOffset);
        const at = (x: number, y: number) => ({x: stageBox.left + offset.x + x, y: stageBox.top + offset.y + y, ...NO_MODIFIERS});
        await app.frame({type: "pointerMove", ...at(6, 3)}, {type: "pointerDown", button: PointerButton.Left, ...at(6, 3)});
        await app.frame({type: "pointerUp", button: PointerButton.Left, ...at(6, 3)});
        await app.settle();
        expect(app.project.workspace?.selection).toEqual([label]);
        session.sceneViews.frameInfo.deliver(uiWorld.uiViewInfo());
        await app.frame({type: "pointerMove", ...at(6, 3)}, {type: "pointerDown", button: PointerButton.Left, ...at(6, 3)});
        await app.frame({type: "pointerMove", ...at(9, 4)});
        await app.frame({type: "pointerUp", button: PointerButton.Left, ...at(9, 4)});
        await app.settle();
        expect([uiWorld.fieldOf(label, "UiOffset", "x"), uiWorld.fieldOf(label, "UiOffset", "y")]).toEqual([7, 3]);
    });

    test("the zoom buttons zoom about the panel's middle, show the actual size and fit the screen in the panel", async () => {
        const {app} = await opened("pixels");
        expect(app.zoomShown).toEqual([1, "100%"]);
        await app.click(app.named("uiViewZoomIn"));
        expect(app.zoomShown).toEqual([UI_VIEW_ZOOM_STEP, "125%"]);
        const size = app.component(app.screen, UiSize), offset = app.component(app.screen, UiOffset), panel = app.project.uiView.panel!;
        expect([size.width, size.height]).toEqual([GAME_WIDTH_UNITS * UI_VIEW_ZOOM_STEP, GAME_HEIGHT_UNITS * UI_VIEW_ZOOM_STEP]);
        expect([offset.x * 2 + size.width, offset.y * 2 + size.height]).toEqual([panel.width, panel.height]);
        await app.click(app.named("uiViewZoomOut"));
        await app.click(app.named("uiViewZoomOut"));
        expect(app.zoomShown).toEqual([1 / UI_VIEW_ZOOM_STEP, "80%"]);
        await app.click(app.named("uiViewActualSize"));
        expect(app.zoomShown).toEqual([1, "100%"]);
        await app.click(app.named("uiViewZoomFit"));
        expect(app.zoomShown[0]).toBe(Math.min(panel.width / GAME_WIDTH_UNITS, panel.height / GAME_HEIGHT_UNITS));
    });

    test("the keys zoom while the view has the focus", async () => {
        const {app} = await opened("pixels");
        await app.press(Key.Equal);
        expect(app.zoomShown).toEqual([1, "100%"]);
        await app.focus(app.stage);
        await app.press(Key.Equal);
        expect(app.zoomShown).toEqual([UI_VIEW_ZOOM_STEP, "125%"]);
        await app.press(Key.Num0);
        expect(app.zoomShown).toEqual([1, "100%"]);
        await app.press(Key.Minus);
        expect(app.zoomShown).toEqual([1 / UI_VIEW_ZOOM_STEP, "80%"]);
        await app.press(Key.F);
        expect(app.zoomShown[0]).toBe(app.project.uiView.panel!.width / GAME_WIDTH_UNITS);
    });

    test("the wheel zooms about the pointer", async () => {
        const {app} = await opened("pixels");
        const stageBox = app.project.uiView.stageBox!, offset = app.component(app.screen, UiOffset);
        const left = offset.x, top = offset.y;
        await app.frame({type: "wheel", delta: WHEEL_IN, x: stageBox.left + left, y: stageBox.top + top, ...NO_MODIFIERS});
        expect([app.zoomShown[0], offset.x, offset.y]).toEqual([UI_VIEW_ZOOM_STEP, left, top]);
    });

    test("a screen larger than the panel opens fitted into it", async () => {
        const {app} = await opened("pixels", LARGE_GAME_SCALE);
        const panel = app.project.uiView.panel!;
        expect(app.zoomShown[0]).toBe(Math.min(panel.width / (GAME_WIDTH_UNITS * LARGE_GAME_SCALE), panel.height / (GAME_HEIGHT_UNITS * LARGE_GAME_SCALE)));
    });

    test("the screen stays fitted while the Game view changes size, until it is zoomed", async () => {
        const {app, session} = await opened("pixels");
        const panel = app.project.uiView.panel!, fitting = (scale: number): number => Math.min(panel.width / (GAME_WIDTH_UNITS * scale), panel.height / (GAME_HEIGHT_UNITS * scale));
        session.frames.show(GAME_WIDTH_UNITS * LARGE_GAME_SCALE, GAME_HEIGHT_UNITS * LARGE_GAME_SCALE);
        await app.settle();
        expect(app.zoomShown[0]).toBe(fitting(LARGE_GAME_SCALE));
        await app.click(app.named("uiViewZoomOut"));
        session.frames.show(GAME_WIDTH_UNITS, GAME_HEIGHT_UNITS);
        await app.settle();
        expect(app.zoomShown[0]).toBe(fitting(LARGE_GAME_SCALE) / UI_VIEW_ZOOM_STEP);
    });

    test("a project drawn in text cells is shown at its actual size only", async () => {
        const {app} = await opened("cells", LARGE_GAME_SCALE);
        const stageBox = app.project.uiView.stageBox!;
        await app.frame({type: "wheel", delta: WHEEL_IN, x: stageBox.left + 1, y: stageBox.top + 1, ...NO_MODIFIERS});
        expect([app.zoomShown[0], app.component(app.named("uiViewZoomIn"), UiInteractable).disabled]).toEqual([1, true]);
    });
});
