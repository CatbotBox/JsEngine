import {createSystems, EntityQuery, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {UI_INPUT_SYSTEMS, UI_SCROLL_LAYOUT_SYSTEMS, UiText} from "@jsengine/engine/ui";
import {COLLABORATORS_HEADING} from "../../model/collaborators";
import type {EditorPlaySessions, EditorSessionExtras} from "../../model/editorSession";
import type {WorkspaceCollaboration, WorkspaceCollaborationFactory} from "../../model/workspaceCollaboration";
import type {CollabMember} from "../../project/collabProtocol";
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

const SELF_ID = 1;
const ANA_COLOR = 0x0090FF;
const BEN_COLOR = 0xF76B15;
const NETWORK_SCREEN_WIDTH = 120;
const NETWORK_SCREEN_HEIGHT = 10;
const NETWORK_SCHEMAS = [EditorAppNetworkEmpty, EditorAppNetworkSessions, EditorAppNetworkSessionLine].map(ctor => ({kind: "component" as const, ctor, name: ctor.name, fields: []}));

class NetworkTestWorld extends AppUiTestWorld {
    public readonly project: EditorAppProject;
    private readonly named: ReadonlyMap<string, Entity>;

    public constructor(extras: EditorSessionExtras) {
        super(new World({platform: new MemoryPlatform()}));
        createSystems(this.world, [...UI_INPUT_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS, EditorAppNetworkSystem]);
        this.named = loadAppPanel(this.world, {panelName: "networkPanel", schemas: NETWORK_SCHEMAS, screenWidth: NETWORK_SCREEN_WIDTH, screenHeight: NETWORK_SCREEN_HEIGHT});
        this.project = this.world.resources.getOrCreate(EditorAppProject);
        openFakeWorkspace(this.project, new FakeEditorWorld().client, new MemoryProjectTree(), extras);
    }

    public lineColors(): TextColor[] {
        const colors: TextColor[] = [];
        new EntityQuery(this.world, [EditorAppNetworkSessionLine, UiText]).stream({read: {text: UiText}}).forEach(({text}) => void colors.push(text.foreground));
        return colors;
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

function collaborationWith(members: () => readonly CollabMember[]): WorkspaceCollaborationFactory {
    return {
        attach: workspace => ({
            requester: workspace.session.client,
            get members() { return members(); },
            selfIdOrNone: SELF_ID,
            undoGuard: undefined,
            rename: () => undefined,
            selectorsOf: () => [],
            settle: async () => false,
            sceneLoaded: () => undefined,
            sceneSaved: () => undefined,
            awaitSaveNotice: async () => undefined,
            documentsRestored: async () => undefined,
            editingResumed: () => undefined,
            sessionReplaced: () => undefined,
            detach: () => undefined,
        } satisfies WorkspaceCollaboration),
    };
}

async function opened(playSessions?: EditorPlaySessions, collaboration?: WorkspaceCollaborationFactory): Promise<NetworkTestWorld> {
    const world = new NetworkTestWorld({...(playSessions === undefined ? {} : {playSessions}), ...(collaboration === undefined ? {} : {collaboration})});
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

    test("lists the collaborators in their colours, this editor first marked as you, and drops them when the session ends", async () => {
        let members: readonly CollabMember[] = [
            {id: SELF_ID, name: "Ana", color: ANA_COLOR, activeScene: "scenes/main.scene.json", selection: []},
            {id: SELF_ID + 1, name: "Ben", color: BEN_COLOR, activeScene: null, selection: []},
        ];
        const network = await opened(undefined, collaborationWith(() => members));
        expect([network.shown("networkEmpty"), network.shown("networkSessions")]).toEqual([false, true]);
        expect(network.lineTexts()).toEqual([COLLABORATORS_HEADING, "Ana (you)  main", "Ben  no scene open"]);
        expect(network.lineColors().slice(1)).toEqual([TextColor.packedRgb(ANA_COLOR), TextColor.packedRgb(BEN_COLOR)]);
        members = [];
        await network.settle();
        expect([network.shown("networkEmpty"), network.lineTexts()]).toEqual([true, []]);
    });
});
