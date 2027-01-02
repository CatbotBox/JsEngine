import {NULL_ENTITY} from "@jsengine/engine/core";
import {afterEach, beforeEach, describe, expect, MemoryPlatform, MemoryUiHost, test} from "@jsengine/engine/testing";
import {UiClipboard, UiFocus, UiHost, UiInteractable} from "@jsengine/engine/ui";
import {FAKE_PROJECT_ID, FakeProjectSharing, fakeRunning, NOT_SHARED} from "../../model/fakeProjectSharing";
import {VISITOR} from "../../model/projectSharingAccess";
import type {ProjectSharingAccess} from "../../model/projectSharingAccess";
import {SHARE_FROM_LOCALHOST_PAGE} from "../../project/ownerRights";
import type {ProjectServerServices} from "../../model/projectServerServices";
import {SHARE_HEADING, START_SHARING, STOP_SHARING} from "../../model/sharingRows";
import {STOP_QUESTION_TITLE} from "../../model/stopSharingQuestion";
import {CollabRole} from "../../project/collabProtocol";
import {NetworkTestWorld} from "./networkTestHarness";

const PAGE = "http://192.168.1.20:8090/app/?backend=pixels";
const NO_EXTRAS = {};

function notUsed(): Promise<never> {
    return Promise.reject(new Error("not used"));
}

function servicesWith(sharing: ProjectSharingAccess): ProjectServerServices {
    return {
        path: "/games/marble", name: "Marble", buildUnavailableReason: undefined, sharing, exportZip: () => Promise.resolve(new Uint8Array(0)),
        generate: notUsed, targetReport: notUsed, packageProject: notUsed, blueprintReport: notUsed,
        editorSettings: notUsed, updateEditorSettings: notUsed,
    };
}

describe("sharing from the Network panel", () => {
    let network: NetworkTestWorld;
    let host: MemoryUiHost;

    beforeEach(() => {
        network = new NetworkTestWorld(new MemoryPlatform(), NO_EXTRAS);
        host = new MemoryUiHost({nativeClipboardEvents: true});
        network.world.resources.insert(new UiHost(host));
    });

    afterEach(() => {
        network.world.stop();
        network.project.dispose();
    });

    async function openedWith(sharing: ProjectSharingAccess): Promise<void> {
        network.session.services = servicesWith(sharing);
        await network.settle();
        await network.settle();
    }

    async function press(name: string): Promise<void> {
        await network.click(network.entityNamed(`sharing.${name}`));
        await network.settle();
        await network.settle();
    }

    function has(text: string): boolean {
        return network.shownTexts().some(shown => shown.includes(text));
    }

    test("the owner starts it, sees the address and the codes, gets new ones and stops it", async () => {
        const server = new FakeProjectSharing();
        await openedWith(server);
        expect([has(SHARE_HEADING), has(START_SHARING), has("EDIT-CODE")]).toEqual([true, true, false]);
        await press("start.start");
        expect([has(START_SHARING), has(`Sharing "Marble"`), has(PAGE), has("EDIT-CODE-1"), has("LOOK-CODE-1")]).toEqual([false, true, true, true, true]);
        await press("sharing.newCodes");
        expect([has("EDIT-CODE-1"), has("EDIT-CODE-2"), has("LOOK-CODE-2")]).toEqual([false, true, true]);
        await press("sharing.stop");
        expect([has(START_SHARING), has(STOP_SHARING), has("EDIT-CODE")]).toEqual([true, false, false]);
        expect(server.changes.map(({action}) => action)).toEqual(["start", "replaceCodes", "stop"]);
    });

    test("the keyboard goes on at a copy button after the start, so that a second press stops nothing", async () => {
        const server = new FakeProjectSharing(), focus = network.world.resources.getOrCreate(UiFocus);
        await openedWith(server);
        await press("start.start");
        expect(focus.focused).toBe(network.entityNamed("sharing.address0.copy"));
        await press("sharing.stop");
        expect(focus.focused).toBe(NULL_ENTITY);
    });

    test("Copy puts the address, Copy Invitation the link with the code on the clipboard, and the notice holds neither", async () => {
        const server = new FakeProjectSharing();
        server.state = {...NOT_SHARED, runningOrNull: fakeRunning()};
        await openedWith(server);
        await press("address0.copy");
        await press("address0.invite");
        await press("guestCode.copy");
        expect(host.writtenTexts).toEqual([PAGE, `${PAGE}&pairing-code=EDIT-CODE-1`, "LOOK-CODE-1"]);
        expect(network.world.resources.get(UiClipboard).text).toBe("LOOK-CODE-1");
        expect(network.project.console.log.entries.some(({text}) => text.includes("CODE-"))).toBe(false);
    });

    test("the buttons that change it are off while a change runs, and the reason of a failure is shown", async () => {
        const server = new FakeProjectSharing();
        await openedWith(server);
        let refuse: (error: Error) => void = () => undefined;
        server.client.change = () => new Promise((_resolve, reject) => refuse = reject);
        await press("start.start");
        const start = network.entityNamed("sharing.start.start");
        expect(network.component(start, UiInteractable).disabled).toBe(true);
        refuse(new Error("the network went away"));
        await network.settle();
        await network.settle();
        expect([has("the network went away"), network.component(network.entityNamed("sharing.start.start"), UiInteractable).disabled]).toEqual([true, false]);
    });

    test("a page without the owner's key says where to share, and a guest or a paired editor sees nothing of it", async () => {
        await openedWith({kind: "refused", problem: SHARE_FROM_LOCALHOST_PAGE});
        expect([has(SHARE_HEADING), has(SHARE_FROM_LOCALHOST_PAGE), has(START_SHARING)]).toEqual([true, true, false]);
        await openedWith(VISITOR);
        expect([has(SHARE_HEADING), network.shown("networkSharing")]).toEqual([false, false]);
    });

    test("is asked for only while the panel is shown, and no longer once the project is closed", async () => {
        const server = new FakeProjectSharing();
        network.world.entityManager.setEnabledState(network.entity("networkPanel"), false);
        await openedWith(server);
        expect([server.asked, server.followers]).toEqual([0, 1]);
        network.world.entityManager.setEnabledState(network.entity("networkPanel"), true);
        await network.settle();
        expect(server.asked).toBe(1);
        network.world.entityManager.setEnabledState(network.entity("networkPanel"), false);
        await network.settle();
        server.announce();
        await network.settle();
        expect(server.asked).toBe(1);
        network.session.services = undefined;
        await network.settle();
        expect([server.followers, has(SHARE_HEADING)]).toEqual([0, false]);
    });

    test("Stop asks first while somebody is in, and sharing goes on when the owner thinks better of it", async () => {
        const server = new FakeProjectSharing(), prompts = network.project.prompts;
        server.state = {...NOT_SHARED, runningOrNull: {...fakeRunning(), visitors: [{name: "Vic", role: CollabRole.Editor, unsavedFiles: []}]}};
        await openedWith(server);
        await press("sharing.stop");
        expect(prompts.pendingChoices.map(({options}) => options.title)).toEqual([STOP_QUESTION_TITLE]);
        prompts.pendingChoices.shift()!.answer(undefined);
        await network.settle();
        expect([server.changes, has(STOP_SHARING)]).toEqual([[], true]);
        await press("sharing.stop");
        prompts.pendingChoices.shift()!.answer(true);
        await network.settle();
        await network.settle();
        expect([server.changes, has(START_SHARING)]).toEqual([[{action: "stop"}], true]);
    });

    test("another project that is shared is named and can be stopped here", async () => {
        const server = new FakeProjectSharing();
        server.state = {...NOT_SHARED, runningOrNull: {...fakeRunning(), projectId: `${FAKE_PROJECT_ID}2`, projectName: "Tanks"}};
        await openedWith(server);
        expect([has(`"Tanks" is shared`), has("EDIT-CODE")]).toEqual([true, false]);
        await press("stopOther.stop");
        expect(has(START_SHARING)).toBe(true);
    });
});
