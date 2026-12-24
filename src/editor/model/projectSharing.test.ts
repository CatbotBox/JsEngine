import {describe, expect, test} from "../../engine/testing/harness";
import {CollabRole} from "../project/collabProtocol";
import {ownerRightsOf, SHARE_FROM_LOCALHOST_PAGE} from "../project/ownerRights";
import {OWNER_KEY_OUTDATED, OwnerKeyRefusedError} from "../project/ownerSharingClient";
import {ServerEventStream} from "../project/serverEvents";
import {PROJECT_EVENT_SHARING_CHANGED} from "../project/sharingApi";
import {RecordingEditorPrompts} from "./editorWorkspaceTestHarness";
import {FAKE_CODE_LIFETIME_MS, FAKE_PROJECT_ID, FAKE_SHARED_AT_MS, FakeProjectSharing, fakeRunning, NOT_SHARED} from "./fakeProjectSharing";
import {NOTHING_KNOWN, ProjectSharing, SHORTEST_CODE_CHECK_MS} from "./projectSharing";
import type {SharingClock} from "./projectSharing";
import {projectSharingAccessOf} from "./projectSharingAccess";
import {stopSharingQuestion} from "./stopSharingQuestion";

const GUEST_CODE_LIFETIME_MS = 60_000;
const START = {action: "start", projectId: FAKE_PROJECT_ID} as const;

class HandClock implements SharingClock {
    public nowMs = FAKE_SHARED_AT_MS;
    public waiting: {readonly delayMs: number, readonly call: () => void} | undefined;

    public now(): number {
        return this.nowMs;
    }

    public after(delayMs: number, call: () => void): () => void {
        const waiting = this.waiting = {delayMs, call};
        return () => {
            if (this.waiting === waiting) this.waiting = undefined;
        };
    }
}

async function answered(): Promise<void> {
    await new Promise(done => setTimeout(done, 0));
}

function sharingOf(server: FakeProjectSharing): {readonly sharing: ProjectSharing, readonly clock: HandClock} {
    const clock = new HandClock();
    return {sharing: new ProjectSharing(server, clock), clock};
}

describe("the sharing of the open project", () => {
    test("is asked for when the panel is shown and again at each change, not while it is hidden", async () => {
        const server = new FakeProjectSharing(), {sharing} = sharingOf(server);
        server.announce();
        await answered();
        expect([server.asked, sharing.view]).toEqual([0, NOTHING_KNOWN]);
        sharing.setVisible(true);
        await answered();
        expect([server.asked, sharing.view.stateOrNone]).toEqual([1, NOT_SHARED]);
        server.state = {...NOT_SHARED, runningOrNull: fakeRunning()};
        server.announce();
        server.announce();
        await answered();
        expect([server.asked, sharing.view.stateOrNone]).toEqual([2, server.state]);
        sharing.setVisible(false);
        server.announce();
        await answered();
        expect(server.asked).toBe(2);
        sharing.dispose();
        expect(server.followers).toBe(0);
    });

    test("starts once however often the button is pressed, and shows what the server answers", async () => {
        const server = new FakeProjectSharing(), {sharing} = sharingOf(server);
        const started = sharing.change(START);
        void sharing.change(START);
        expect(sharing.view.changing).toBe(true);
        await started;
        expect([server.changes, sharing.view]).toEqual([[START], {stateOrNone: server.state, problemOrNone: undefined, changing: false}]);
        await sharing.change({action: "replaceCodes"});
        await sharing.change({action: "stop"});
        expect([server.changes.length, sharing.view.stateOrNone]).toEqual([3, NOT_SHARED]);
    });

    test("stops at once when nobody is in, and asks first when somebody is, with who is in at that moment", async () => {
        const server = new FakeProjectSharing(), {sharing} = sharingOf(server), prompts = new RecordingEditorPrompts();
        await sharing.change(START);
        await sharing.stop(prompts);
        expect([prompts.askedChoices, server.state.runningOrNull]).toEqual([[], null]);
        await sharing.change(START);
        const visitors = [{name: "Vic", role: CollabRole.Editor, unsavedFiles: []}], running = {...fakeRunning(), visitors};
        server.state = {...NOT_SHARED, runningOrNull: running};
        await Promise.all([sharing.stop(prompts), sharing.stop(prompts)]);
        expect([prompts.askedChoices.map(({message}) => message), server.state.runningOrNull]).toEqual([[stopSharingQuestion(visitors).message], running]);
        prompts.choiceAnswer = true;
        await sharing.stop(prompts);
        expect([prompts.askedChoices.length, sharing.view.stateOrNone]).toEqual([2, NOT_SHARED]);
    });

    test("stops nothing while it cannot learn who is in, and says why", async () => {
        const server = new FakeProjectSharing(), {sharing} = sharingOf(server);
        await sharing.change(START);
        server.failure = new Error("the network went away");
        await sharing.stop(new RecordingEditorPrompts());
        expect([server.changes, sharing.view.problemOrNone]).toEqual([[START], "the network went away"]);
    });

    test("keeps what it knew beside the reason of a failure, and forgets the reason at the next answer", async () => {
        const server = new FakeProjectSharing(), {sharing} = sharingOf(server);
        sharing.setVisible(true);
        await answered();
        server.failure = new Error("port 8090 is taken");
        await sharing.change(START);
        expect(sharing.view).toEqual({stateOrNone: NOT_SHARED, problemOrNone: "port 8090 is taken", changing: false});
        server.failure = undefined;
        server.announce();
        await answered();
        expect(sharing.view.problemOrNone).toBe(undefined);
    });

    test("forgets what it knew once the server no longer takes the key, because the sharing it saw ended with the old server", async () => {
        const server = new FakeProjectSharing(), {sharing} = sharingOf(server);
        server.state = {...NOT_SHARED, runningOrNull: fakeRunning()};
        sharing.setVisible(true);
        await answered();
        server.failure = new OwnerKeyRefusedError();
        server.announce();
        await answered();
        expect(sharing.view).toEqual({stateOrNone: undefined, problemOrNone: OWNER_KEY_OUTDATED, changing: false});
    });

    test("waits for the code that runs out first", async () => {
        const server = new FakeProjectSharing(), {sharing, clock} = sharingOf(server);
        const guestCode = {code: "LOOK-CODE-1", expiresAtMs: FAKE_SHARED_AT_MS + GUEST_CODE_LIFETIME_MS};
        server.state = {...NOT_SHARED, runningOrNull: {...fakeRunning(), guestCode}};
        sharing.setVisible(true);
        await answered();
        expect(clock.waiting?.delayMs).toBe(GUEST_CODE_LIFETIME_MS);
        sharing.dispose();
    });

    test("asks again when a code runs out, only while the panel is shown, and never in a tight loop", async () => {
        const server = new FakeProjectSharing(), {sharing, clock} = sharingOf(server);
        server.state = {...NOT_SHARED, runningOrNull: fakeRunning()};
        sharing.setVisible(true);
        await answered();
        expect(clock.waiting?.delayMs).toBe(FAKE_CODE_LIFETIME_MS);
        clock.nowMs += FAKE_CODE_LIFETIME_MS;
        clock.waiting?.call();
        await answered();
        expect([server.asked, clock.waiting?.delayMs]).toEqual([2, SHORTEST_CODE_CHECK_MS]);
        sharing.setVisible(false);
        expect(clock.waiting).toBe(undefined);
        sharing.setVisible(true);
        await answered();
        sharing.dispose();
        expect(clock.waiting).toBe(undefined);
    });
});

describe("the access to the sharing", () => {
    test("without the owner's key says where to share instead, and nothing can be asked", () => {
        const events = new ServerEventStream("", {fetch: () => Promise.reject(new Error("not used"))});
        const server = {fetch: () => Promise.reject(new Error("not used")), events, projectId: FAKE_PROJECT_ID};
        const refused = {kind: "refused", problem: SHARE_FROM_LOCALHOST_PAGE} as const;
        expect([projectSharingAccessOf(server), projectSharingAccessOf(server, ownerRightsOf(undefined))]).toEqual([refused, refused]);
    });

    test("with it hears of changes and of a server that is back", async () => {
        const events = new ServerEventStream("", {fetch: async () => ({ok: true, status: 200, body: new ReadableStream<Uint8Array>()})});
        const access = projectSharingAccessOf({fetch: () => Promise.reject(new Error("not used")), events, projectId: FAKE_PROJECT_ID}, ownerRightsOf("key"));
        let heard = 0;
        const stop = access.kind === "owner" ? access.onChanged(() => heard++) : undefined;
        await answered();
        const heardAtOpening = heard;
        events.deliver(PROJECT_EVENT_SHARING_CHANGED, {});
        stop?.();
        events.deliver(PROJECT_EVENT_SHARING_CHANGED, {});
        events.close();
        expect([heardAtOpening, heard]).toEqual([1, 2]);
    });
});
