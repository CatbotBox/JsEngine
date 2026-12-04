import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {Key, NO_MODIFIERS} from "@jsengine/engine/input";
import type {InputEvent} from "@jsengine/engine/input";
import {isDockPanelOpen, isFloatingPanel, stackOfPanel, UiFocus, UiWorldView} from "@jsengine/engine/ui";
import {FLOATING_PANELS_STORAGE_KEY} from "../../model/floatingDockPanels";
import {FakeEditorWorld} from "../../model/fakeEditorWorld";
import type {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {GAME_VIEW_ID} from "../../project/dockPanelIds";
import type {ClientViewId} from "../../project/dockPanelIds";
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

class RecordingSink {
    public readonly received: InputEvent[] = [];

    public sendInput(events: readonly InputEvent[]): void {
        this.received.push(...events);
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
        const remembered = editorAppStorageOf(app.world).read(FLOATING_PANELS_STORAGE_KEY) ?? "";
        expect([isFloatingPanel(app.layout, FIRST_PANEL), app.component(floatedView, UiWorldView).source === session.clientViews.views[0].frames, remembered.includes(FIRST_PANEL)]).toEqual([true, true, false]);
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
});
