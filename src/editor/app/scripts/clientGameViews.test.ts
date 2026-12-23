import {afterEach, describe, expect, MemoryPlatform, MemoryUiHost, test} from "@jsengine/engine/testing";
import {Key, NO_MODIFIERS} from "@jsengine/engine/input";
import type {InputEvent, Modifiers} from "@jsengine/engine/input";
import {parentEntityOf} from "@jsengine/engine/scene";
import {isDockPanelOpen, isFloatingPanel, stackOfPanel, UiClipboard, UiFocus, UiHost, UiOffset, UiRect, UiSize, UiText, UiWorldView} from "@jsengine/engine/ui";
import type {EditorRequest, EditorResultOf} from "../../editorProtocol";
import {FakeEditorWorld} from "../../model/fakeEditorWorld";
import type {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {FREE_ASPECT} from "../../model/gameViewAspect";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import type {ProjectClientWorldLink} from "../../model/projectClientViews";
import {ProjectWorldTextInput} from "../../model/projectWorldTextInput";
import {GAME_VIEW_ID} from "../../project/dockPanelIds";
import type {ClientViewId} from "../../project/dockPanelIds";
import {DOCK_LAYOUT_STORAGE_KEY} from "../../project/dockWindows";
import {openFakeWorkspace} from "./appTestWorkspace";
import {ClientGameViewsTestWorld} from "./clientGameViewsTestHarness";
import {EditorAppPanel} from "./components";
import {editorAppStorageOf} from "./editorAppStorage";

const TWO_CLIENTS = 2;
const FIRST_CLIENT = 1;
const SECOND_CLIENT = 2;
const FIRST_PANEL: ClientViewId = "client:1";
const SECOND_PANEL: ClientViewId = "client:2";
const KEY_DOWN: InputEvent = {type: "keyDown", key: Key.W, repeat: false, ...NO_MODIFIERS};
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const COPY: InputEvent = {type: "keyDown", key: Key.C, repeat: false, ...CTRL};
const SQUARE_ASPECT = "1:1";
const CENTRING_TOLERANCE = 1;
const ONE_PIXEL_PER_UNIT = {x: 1, y: 1};
const CLIENT_CARET = {x: 3, y: 2, width: 1, height: 1};
const CLIENT_SELECTION = "picked in Client 1";
const CLIENT_ENTITY_COUNT = 7;
const STATS_ON = {option: "stats" as const, enabled: true};
const STATS_OFF = {option: "stats" as const, enabled: false};

class RecordingSink implements ProjectClientWorldLink {
    public readonly received: InputEvent[] = [];
    public readonly textInput = new ProjectWorldTextInput();

    public sendInput(events: readonly InputEvent[]): void {
        this.received.push(...events);
    }

    public request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        if (request.op !== "getTickStats") return Promise.reject(new Error(`no ${request.op} in this test`));
        return Promise.resolve({ticks: 0, tickMsTotal: 0, timeMs: 0, gameplayTicks: 0, entityCount: CLIENT_ENTITY_COUNT} as EditorResultOf<R>);
    }
}

const worlds: ClientGameViewsTestWorld[] = [];

afterEach(() => {
    for (const world of worlds.splice(0)) world.dispose();
});

async function docked(): Promise<{app: ClientGameViewsTestWorld, session: FakeProjectWorldSession}> {
    const app = new ClientGameViewsTestWorld(new MemoryPlatform());
    worlds.push(app);
    const session = openFakeWorkspace(app.project, new FakeEditorWorld().client, new MemoryProjectTree());
    await app.settle();
    return {app, session};
}

async function playingTwoClients(): Promise<{app: ClientGameViewsTestWorld, session: FakeProjectWorldSession}> {
    const opened = await docked();
    opened.session.clientViews.open(TWO_CLIENTS);
    opened.session.clientViews.focus(FIRST_CLIENT);
    await opened.app.settle();
    await opened.app.settle();
    return opened;
}

describe("the editor app's client Game panels (multiplayer Play)", () => {
    test("each client of a multiplayer Play gets a tab beside Game, titled after its client and showing its own world's frames", async () => {
        const {app, session} = await playingTwoClients();
        const gameStack = stackOfPanel(app.layout, GAME_VIEW_ID);
        expect(gameStack?.panels.slice(-TWO_CLIENTS)).toEqual([FIRST_PANEL, SECOND_PANEL]);
        expect([FIRST_PANEL, SECOND_PANEL].map(panel => app.component(app.panelOf(panel)!, EditorAppPanel).title)).toEqual(["Game (Client 1)", "Game (Client 2)"]);
        const [first, second] = session.clientViews.views;
        expect([app.component(app.viewOf(FIRST_CLIENT)!, UiWorldView).source === first.frames, app.component(app.viewOf(SECOND_CLIENT)!, UiWorldView).source === second.frames]).toEqual([true, true]);
    });

    test("Client 1's tab comes forward and its view takes the focus, so keys reach that client's world and no other", async () => {
        const {app, session} = await playingTwoClients();
        expect([stackOfPanel(app.layout, GAME_VIEW_ID)?.active, app.world.resources.getOrCreate(UiFocus).focused === app.viewOf(FIRST_CLIENT), session.clientViews.focusRequest]).toEqual([FIRST_PANEL, true, undefined]);
        const [first, second] = session.clientViews.views;
        const firstSink = new RecordingSink(), secondSink = new RecordingSink();
        first.attach(firstSink);
        second.attach(secondSink);
        await app.frame(KEY_DOWN);
        expect([firstSink.received.some(event => event.type === "keyDown"), secondSink.received.some(event => event.type === "keyDown")]).toEqual([true, false]);
    });

    test("a client tab the user closes stays closed while the play runs, and Stop removes the rest and brings Game back", async () => {
        const {app, session} = await playingTwoClients();
        app.project.ui.closePanel(SECOND_PANEL);
        await app.settle();
        expect([stackOfPanel(app.layout, SECOND_PANEL), app.panelOf(SECOND_PANEL), app.viewOf(SECOND_CLIENT)]).toEqual([undefined, undefined, undefined]);
        await app.settle();
        expect(stackOfPanel(app.layout, SECOND_PANEL)).toBeUndefined();
        session.clientViews.close();
        await app.settle();
        expect([stackOfPanel(app.layout, FIRST_PANEL), app.panelOf(FIRST_PANEL), app.viewOf(FIRST_CLIENT), stackOfPanel(app.layout, GAME_VIEW_ID)?.active]).toEqual([undefined, undefined, undefined, GAME_VIEW_ID]);
    });

    test("a floated client tab shows its world over the dock, Stop takes it away, and it is not remembered for the next start", async () => {
        const {app, session} = await playingTwoClients();
        app.project.ui.floating.floatPanel(FIRST_PANEL);
        await app.settle();
        const floatedView = app.viewOf(FIRST_CLIENT)!;
        const remembered = editorAppStorageOf(app.world).read(DOCK_LAYOUT_STORAGE_KEY);
        expect([isFloatingPanel(app.layout, FIRST_PANEL), app.component(floatedView, UiWorldView).source === session.clientViews.views[0].frames, remembered?.includes(GAME_VIEW_ID), remembered?.includes(FIRST_PANEL)]).toEqual([true, true, true, false]);
        session.clientViews.close();
        await app.settle();
        expect([isDockPanelOpen(app.layout, FIRST_PANEL), app.layout.floating.length, app.panelOf(FIRST_PANEL), app.world.entityManager.exists(floatedView)]).toEqual([false, 0, undefined, false]);
    });

    test("the next multiplayer Play opens fresh client tabs", async () => {
        const {app, session} = await playingTwoClients();
        session.clientViews.close();
        await app.settle();
        session.clientViews.open(TWO_CLIENTS);
        await app.settle();
        const [first] = session.clientViews.views;
        expect([stackOfPanel(app.layout, FIRST_PANEL)?.id === stackOfPanel(app.layout, GAME_VIEW_ID)?.id, app.component(app.viewOf(FIRST_CLIENT)!, UiWorldView).source === first.frames]).toEqual([true, true]);
    });

    test("a client tab is letterboxed to the Game view's stored aspect inside its own frame, and the free aspect fills it again", async () => {
        const {app} = await playingTwoClients();
        const view = app.viewOf(FIRST_CLIENT)!;
        const frame = app.component(parentEntityOf(app.world, view)!, UiRect);
        app.project.gameViewAspect.setGameViewAspect(SQUARE_ASPECT);
        await app.settle();
        const boxed = app.component(view, UiRect), size = app.component(view, UiSize);
        const letterboxed = (boxed.width < frame.width) !== (boxed.height < frame.height);
        const centredAcross = Math.abs((boxed.x - frame.x) - (frame.x + frame.width - boxed.x - boxed.width)) < CENTRING_TOLERANCE;
        const centredDown = Math.abs((boxed.y - frame.y) - (frame.y + frame.height - boxed.y - boxed.height)) < CENTRING_TOLERANCE;
        expect([size.widthMode, size.heightMode, letterboxed, centredAcross, centredDown]).toEqual(["fixed", "fixed", true, true, true]);
        app.project.gameViewAspect.setGameViewAspect(FREE_ASPECT.id);
        await app.settle();
        const filled = app.component(view, UiRect);
        expect([filled.x, filled.y, filled.width, filled.height]).toEqual([frame.x, frame.y, frame.width, frame.height]);
    });

    test("the focused client tab relays its world's caret and selection to the app host, and Ctrl+C copies that client's selection", async () => {
        const {app, session} = await playingTwoClients();
        const host = new MemoryUiHost();
        app.world.resources.insert(new UiHost(host));
        const [first, second] = session.clientViews.views;
        const firstWorld = new RecordingSink(), secondWorld = new RecordingSink();
        first.attach(firstWorld);
        second.attach(secondWorld);
        const rect = app.component(app.viewOf(FIRST_CLIENT)!, UiRect);
        first.frames.show(rect.width, rect.height);
        first.frames.receive({frame: undefined, screenUnit: ONE_PIXEL_PER_UNIT, release: () => undefined});
        firstWorld.textInput.receive({type: "textInputState", caretRect: CLIENT_CARET});
        firstWorld.textInput.receive({type: "clipboardText", text: CLIENT_SELECTION});
        await app.frame();
        const caret = host.textInputStates.at(-1)?.caretRect;
        expect([caret, host.copyTexts.at(-1)]).toEqual([{...CLIENT_CARET, x: rect.x + CLIENT_CARET.x, y: rect.y + CLIENT_CARET.y}, CLIENT_SELECTION]);
        await app.frame(COPY);
        expect([host.writtenTexts, app.world.resources.getOrCreate(UiClipboard).text, secondWorld.received.some(event => event.type === "keyDown")]).toEqual([[CLIENT_SELECTION], CLIENT_SELECTION, false]);
    });

    test("with Stats on, the shown client tab gets its own overlay at its top-left with its world's entity count, and Stats off removes it", async () => {
        const {app, session} = await playingTwoClients();
        const [first, second] = session.clientViews.views;
        first.attach(new RecordingSink());
        second.attach(new RecordingSink());
        app.project.workspace!.setGameViewOption(STATS_ON);
        await app.settle();
        await app.settle();
        const view = app.component(app.viewOf(FIRST_CLIENT)!, UiRect);
        const overlays = app.statsOverlays().map(overlay => [app.component(overlay, UiOffset).x, app.component(overlay, UiOffset).y, app.component(overlay, UiText).text.includes(`Entities ${CLIENT_ENTITY_COUNT}`)]);
        expect(overlays).toEqual([[view.x, view.y, true]]);
        app.project.workspace!.setGameViewOption(STATS_OFF);
        await app.settle();
        expect(app.statsOverlays()).toEqual([]);
    });
});
