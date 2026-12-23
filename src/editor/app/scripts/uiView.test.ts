import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import type {SchemaEntry} from "@jsengine/engine/scene";
import {UI_INPUT_SYSTEMS, UiOffset, UiSize, UiWorldView} from "@jsengine/engine/ui";
import {UiLines} from "@jsengine/engine/ui/lines";
import type {EditorUiBox} from "../../editorProtocol";
import {editorSessionOf} from "../../model/editorSession";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {FakeUiWorld} from "../../model/fakeUiWorld";
import {UI_VIEW_ID} from "../../project/dockPanelIds";
import type {ProjectEntry, ProjectFileSystem} from "../../project/projectFileSystem";
import {AppUiTestWorld} from "./appUiTestWorld";
import {loadAppPanel} from "./appPanelLoading";
import {EditorAppUiView, EditorAppUiViewScreen} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppUiViewInputSystem} from "./uiViewInput";
import {EditorAppUiViewOverlaySystem} from "./uiViewOverlay";
import {EditorAppUiViewSystem} from "./uiViewPanel";

const PROJECT = {name: "UI fixture", startScene: null};
const NO_ENTRIES: readonly ProjectEntry[] = [];
const FILES = {rootLabel: "fixture", list: () => Promise.resolve(NO_ENTRIES)} as unknown as ProjectFileSystem;
const SCHEMAS: readonly SchemaEntry[] = [EditorAppUiView, EditorAppUiViewScreen].map((ctor): SchemaEntry => ({kind: "component", ctor, name: ctor.name, fields: []}));
const APP_SCREEN_WIDTH = 80;
const APP_SCREEN_HEIGHT = 40;
const GAME_WIDTH_UNITS = 40;
const GAME_HEIGHT_UNITS = 20;
const PROJECT_PIXEL_SCALE = 2;

class UiViewTestWorld extends AppUiTestWorld {
    public readonly project: EditorAppProject;
    public readonly stage: Entity;
    public readonly screen: Entity;

    public constructor() {
        super(new World({platform: new MemoryPlatform()}));
        createSystems(this.world, [...UI_INPUT_SYSTEMS, EditorAppUiViewSystem, EditorAppUiViewInputSystem, EditorAppUiViewOverlaySystem]);
        const named = loadAppPanel(this.world, {panelName: "uiPanel", schemas: SCHEMAS, screenWidth: APP_SCREEN_WIDTH, screenHeight: APP_SCREEN_HEIGHT});
        this.stage = named.get("uiView")!;
        this.screen = named.get("uiViewScreen")!;
        this.project = this.world.resources.getOrCreate(EditorAppProject);
    }
}

const worlds: UiViewTestWorld[] = [];

afterEach(() => {
    for (const world of worlds.splice(0)) world.project.dispose();
});

function box(x: number, y: number, width: number, height: number): EditorUiBox {
    return {x, y, width, height};
}

async function opened() {
    const app = new UiViewTestWorld();
    worlds.push(app);
    const uiWorld = new FakeUiWorld();
    const label = uiWorld.addInspected("label", [{typeName: "UiOffset", fields: {x: 4, y: 2, anchorX: 0, anchorY: 0}}]);
    uiWorld.nodes = [{entity: label, parent: null, rect: box(4, 2, 10, 2), visible: box(4, 2, 10, 2), rootScale: 1, placement: "free", offset: {x: 4, y: 2, anchorX: 0, anchorY: 0}}];
    const session = new FakeProjectWorldSession("cells");
    session.editorSession = editorSessionOf({client: uiWorld.client, events: app.project.workspaceHost.events}, {files: FILES, project: PROJECT}, {sceneFrames: session.sceneViews.frameInfo});
    app.project.session = session;
    app.project.worldChanged("started");
    session.frames.show(GAME_WIDTH_UNITS, GAME_HEIGHT_UNITS);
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
    test("shows the project's UI frames at the Game view's size, centred in the panel, and outlines the screen", async () => {
        const {app, frames} = await opened();
        expect(app.component(app.screen, UiWorldView).source).toBe(frames);
        const size = app.component(app.screen, UiSize), offset = app.component(app.screen, UiOffset);
        expect([size.widthMode, size.width, size.height]).toEqual(["fixed", GAME_WIDTH_UNITS, GAME_HEIGHT_UNITS]);
        const panel = app.project.uiView.panel!;
        expect([offset.x, offset.y]).toEqual([(panel.width - GAME_WIDTH_UNITS) / 2, (panel.height - GAME_HEIGHT_UNITS) / 2]);
        expect(app.component(app.stage, UiLines).count).toBeGreaterThan(0);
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
});
