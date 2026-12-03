import {createSystems, EntityQuery, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {UI_INPUT_SYSTEMS, UI_SCROLL_LAYOUT_SYSTEMS, UiText} from "@jsengine/engine/ui";
import type {EditorPlaySessions} from "../../model/editorSession";
import {FakeEditorWorld} from "../../model/fakeEditorWorld";
import {FAKE_SERVER_STATS, FakePlaySessions} from "../../model/fakePlaySessions";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {NO_MULTIPLAYER_TEXT, networkSessionLine} from "../../model/networkSessionLines";
import {loadAppPanel} from "./appPanelLoading";
import {openFakeWorkspace} from "./appTestWorkspace";
import {AppUiTestWorld} from "./appUiTestWorld";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppNetworkEmpty, EditorAppNetworkSessionLine, EditorAppNetworkSessions} from "./networkComponents";
import {EditorAppNetworkSystem, SINGLE_PLAYER_APP_TEXT} from "./networkPanel";

const NETWORK_SCREEN_WIDTH = 120;
const NETWORK_SCREEN_HEIGHT = 10;
const NETWORK_SCHEMAS = [EditorAppNetworkEmpty, EditorAppNetworkSessions, EditorAppNetworkSessionLine].map(ctor => ({kind: "component" as const, ctor, name: ctor.name, fields: []}));

class NetworkTestWorld extends AppUiTestWorld {
    public readonly project: EditorAppProject;
    private readonly named: ReadonlyMap<string, Entity>;

    public constructor(playSessions: EditorPlaySessions | undefined) {
        super(new World({platform: new MemoryPlatform()}));
        createSystems(this.world, [...UI_INPUT_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS, EditorAppNetworkSystem]);
        this.named = loadAppPanel(this.world, {panelName: "networkPanel", schemas: NETWORK_SCHEMAS, screenWidth: NETWORK_SCREEN_WIDTH, screenHeight: NETWORK_SCREEN_HEIGHT});
        this.project = this.world.resources.getOrCreate(EditorAppProject);
        openFakeWorkspace(this.project, new FakeEditorWorld().client, new MemoryProjectTree(), playSessions === undefined ? {} : {playSessions});
    }

    public shown(name: string): boolean {
        return this.world.entityManager.isEnabled(this.named.get(name)!);
    }

    public emptyText(): string {
        return this.component(this.named.get("networkEmpty")!, UiText).text;
    }

    public lineTexts(): string[] {
        const texts: string[] = [];
        new EntityQuery(this.world, [EditorAppNetworkSessionLine, UiText]).stream({read: {text: UiText}}).forEach(({text}) => void texts.push(text.text));
        return texts;
    }
}

const worlds: NetworkTestWorld[] = [];

afterEach(() => {
    for (const world of worlds.splice(0)) world.project.dispose();
});

async function opened(playSessions?: EditorPlaySessions): Promise<NetworkTestWorld> {
    const world = new NetworkTestWorld(playSessions);
    worlds.push(world);
    await world.settle();
    return world;
}

describe("the editor app's Network panel", () => {
    test("says the app plays single-player when its session hosts no play sessions", async () => {
        const network = await opened();
        expect([network.emptyText(), network.shown("networkEmpty"), network.shown("networkSessions")]).toEqual([SINGLE_PLAYER_APP_TEXT, true, false]);
    });

    test("shows a line of stats per running session while it is shown, and the DOM's empty text once they stop", async () => {
        const play = new FakePlaySessions();
        const network = await opened(play);
        expect(network.emptyText()).toBe(NO_MULTIPLAYER_TEXT);
        play.start();
        await network.settle();
        expect([network.shown("networkEmpty"), network.shown("networkSessions")]).toEqual([false, true]);
        expect(network.lineTexts()).toEqual([networkSessionLine(play.sessions[0], FAKE_SERVER_STATS).text, networkSessionLine(play.sessions[1], null).text]);
        play.stop();
        await network.settle();
        expect([network.shown("networkEmpty"), network.shown("networkSessions"), network.lineTexts()]).toEqual([true, false, []]);
    });
});
