import {Color, TextColor} from "@jsengine/engine/rendering";
import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {UiTextField} from "@jsengine/engine/ui";
import type {NetworkRoomChatMessage} from "@jsengine/engine/network/room";
import {CHAT_EMPTY_TEXT, CHAT_HEADING, chatTimeText} from "../../model/collabChat";
import {COLLABORATORS_HEADING} from "../../model/collaborators";
import type {EditorPlaySessions} from "../../model/editorSession";
import type {WorkspaceCollaboration, WorkspaceCollaborationFactory} from "../../model/workspaceCollaboration";
import type {CollabMember} from "../../project/collabProtocol";
import {DOCK_PANEL_TITLES} from "../../project/dockPanelTitles";
import {FAKE_SERVER_STATS, FakePlaySessions} from "../../model/fakePlaySessions";
import {NO_MULTIPLAYER_TEXT, networkSessionLine} from "../../model/networkSessionLines";
import {NetworkTestWorld} from "./networkTestHarness";

const SELF_ID = 1;
const ANA_COLOR = Color.hex("#0090ff");
const BEN_COLOR = Color.hex("#f76b15");
const CHAT_TIME_MS = Date.UTC(2026, 11, 4, 9, 5);

class FakeChat {
    public messages: readonly NetworkRoomChatMessage[] = [];
    public unread = 0;
    public readonly sent: string[] = [];
}

const worlds: NetworkTestWorld[] = [];

afterEach(() => {
    for (const world of worlds.splice(0)) world.project.dispose();
});

function collaborationWith(members: () => readonly CollabMember[], chat: FakeChat = new FakeChat()): WorkspaceCollaborationFactory {
    return {
        attach: workspace => ({
            requester: workspace.session.client,
            get members() { return members(); },
            selfIdOrNone: SELF_ID,
            undoGuard: undefined,
            relaying: false,
            settled: true,
            position: {room: 0, appliedSeqs: new Map(), nextOpId: 0},
            get chat() { return chat.messages; },
            get unreadChat() { return chat.unread; },
            sendChat: text => {
                chat.sent.push(text);
                return text.trim().length > 0;
            },
            markChatRead: () => chat.unread = 0,
            rename: () => undefined,
            selectorsOf: () => [],
            settle: async () => false,
            sceneLoaded: () => undefined,
            sceneSaved: () => undefined,
            awaitSaveNotice: async () => undefined,
            documentsRestored: async () => undefined,
            shareUnsavedScenes: async () => undefined,
            whenCaughtUp: async () => undefined,
            sharesWithOthers: false,
            canReturnTo: () => true,
            returnedTo: async () => undefined,
            editingResumed: () => undefined,
            sessionReplaced: () => undefined,
            detach: () => undefined,
        } satisfies WorkspaceCollaboration),
    };
}

async function opened(playSessions?: EditorPlaySessions, collaboration?: WorkspaceCollaborationFactory): Promise<NetworkTestWorld> {
    const world = new NetworkTestWorld(new MemoryPlatform(), {...(playSessions === undefined ? {} : {playSessions}), ...(collaboration === undefined ? {} : {collaboration})});
    worlds.push(world);
    await world.settle();
    return world;
}

describe("the editor app's Network panel", () => {
    test("says how to start a multiplayer Play while no session runs", async () => {
        const network = await opened();
        expect([network.emptyText(), network.shown("networkEmpty"), network.shown("networkSessions")]).toEqual([NO_MULTIPLAYER_TEXT, true, false]);
    });

    test("shows a line of stats per running session while it is shown, and the empty text once they stop", async () => {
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
            {id: SELF_ID, name: "Ana", color: ANA_COLOR, role: "editor", presence: {activeScene: "scenes/main.scene.json", selection: [], unsavedFiles: []}},
            {id: SELF_ID + 1, name: "Ben", color: BEN_COLOR, role: "editor", presence: {activeScene: null, selection: [], unsavedFiles: []}},
        ];
        const network = await opened(undefined, collaborationWith(() => members));
        expect([network.shown("networkEmpty"), network.shown("networkSessions")]).toEqual([false, true]);
        expect(network.lineTexts()).toEqual([COLLABORATORS_HEADING, "Ana (you)  main", "Ben  no scene open", CHAT_HEADING, CHAT_EMPTY_TEXT]);
        expect(network.lineColors().slice(1, 3)).toEqual([TextColor.packedRgb(ANA_COLOR), TextColor.packedRgb(BEN_COLOR)]);
        members = [];
        await network.settle();
        expect([network.shown("networkEmpty"), network.lineTexts(), network.shown("networkChatInput")]).toEqual([true, [], false]);
    });

    test("marks read-only guests, shows the chat in the senders' colours, sends typed messages and counts unread ones on the tab while hidden", async () => {
        const members: readonly CollabMember[] = [
            {id: SELF_ID, name: "Ana", color: ANA_COLOR, role: "editor", presence: {activeScene: null, selection: [], unsavedFiles: []}},
            {id: SELF_ID + 1, name: "Gus", color: BEN_COLOR, role: "guest", presence: {activeScene: null, selection: [], unsavedFiles: []}},
        ];
        const chat = new FakeChat();
        chat.messages = [{id: 1, memberId: SELF_ID + 1, name: "Gus", color: BEN_COLOR, text: "hi all", timeMs: CHAT_TIME_MS}];
        chat.unread = 1;
        const network = await opened(undefined, collaborationWith(() => members, chat));
        expect(network.lineTexts()).toEqual([COLLABORATORS_HEADING, "Ana (you)  no scene open", "Gus  no scene open  [Guest]", CHAT_HEADING, `${chatTimeText(CHAT_TIME_MS)} Gus: hi all`]);
        expect(network.lineColors()[4]).toBe(TextColor.packedRgb(BEN_COLOR));
        expect(network.shown("networkChatInput")).toBe(true);
        await network.typeAndSubmit(network.entity("networkChatInput"), "hello there");
        expect([chat.sent, network.component(network.entity("networkChatInput"), UiTextField).text]).toEqual([["hello there"], ""]);
        expect([chat.unread, network.panelTitle()]).toEqual([0, DOCK_PANEL_TITLES.network]);
        network.world.entityManager.setEnabledState(network.entity("networkPanel"), false);
        await network.settle();
        chat.unread = 2;
        await network.settle();
        expect(network.panelTitle()).toBe(`${DOCK_PANEL_TITLES.network} (2)`);
    });
});
