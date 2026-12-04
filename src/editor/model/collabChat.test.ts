import {describe, expect, test} from "../../engine/testing/harness";
import type {CollabChatMessage, CollabMember} from "../project/collabProtocol";
import {chatAvailable, chatLines, chatLineText, chatTimeText, titleWithUnread} from "./collabChat";
import type {WorkspaceCollaboration} from "./workspaceCollaboration";

const ANA: CollabMember = {id: 1, name: "Ana", color: 0x0090FF, role: "editor", activeScene: null, selection: []};
const SENT_AT = new Date(2026, 11, 4, 7, 3).getTime();
const HELLO: CollabChatMessage = {id: 4, memberId: ANA.id, name: "Ana", color: ANA.color, text: "hello", timeMs: SENT_AT};

function collaboration(members: readonly CollabMember[], chat: readonly CollabChatMessage[]): WorkspaceCollaboration {
    return {members, chat} as Partial<WorkspaceCollaboration> as WorkspaceCollaboration;
}

describe("chat presentation", () => {
    test("a line reads as local hours and minutes, the sender and the text, in the sender's colour", () => {
        const [line] = chatLines(collaboration([ANA], [HELLO]));
        expect([chatTimeText(SENT_AT), chatLineText(line), line.color]).toEqual(["07:03", "07:03 Ana: hello", ANA.color]);
        expect(chatLines(undefined)).toEqual([]);
    });

    test("chat is offered only once the room lists members", () => {
        expect([chatAvailable(undefined), chatAvailable(collaboration([], [])), chatAvailable(collaboration([ANA], []))]).toEqual([false, false, true]);
    });

    test("a tab title carries the unread count only when there is one", () => {
        expect([titleWithUnread("Network", 0), titleWithUnread("Network", 3)]).toEqual(["Network", "Network (3)"]);
    });
});
