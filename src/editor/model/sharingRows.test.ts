import {describe, expect, test} from "../../engine/testing/harness";
import {SHARE_FROM_OUTER_EDITOR} from "../project/ownerRights";
import type {ShareAddress, SharingState} from "../project/sharingApi";
import {ShareReach} from "../project/sharingApi";
import {FAKE_PROJECT_ID, FakeProjectSharing, fakeRunning, HOME_ADDRESS, INTERNET_ADDRESS, NOT_SHARED} from "./fakeProjectSharing";
import {NOTHING_KNOWN} from "./projectSharing";
import {VISITOR} from "./projectSharingAccess";
import {EDITORS_CAN_BUILD, ENCRYPTED, INVITE_TRUSTED_PEOPLE, NETWORK_CAN_JOIN, NO_ADDRESS, NOT_ENCRYPTED, ONLY_THIS_COMPUTER_CAN_JOIN, SHARE_HEADING, SHARING_GOES_ON, sharingRows} from "./sharingRows";
import type {SharingRow} from "./sharingRows";

const OWNER = new FakeProjectSharing();
const SHARED: SharingState = {...NOT_SHARED, runningOrNull: fakeRunning()};
const INTERNET_IPV6_ADDRESS: ShareAddress = {host: "2001:db8::7", interfaceNameOrNull: "eth0", reach: ShareReach.Internet};
const PAGE = "http://192.168.1.20:8090/app/?backend=pixels";

function rowsOf(state: SharingState, problemOrNone?: string): readonly SharingRow[] {
    return sharingRows(OWNER, {stateOrNone: state, problemOrNone, changing: false});
}

function textsOf(rows: readonly SharingRow[]): string[] {
    return rows.map(({labelOrNone, text, buttons}) => [labelOrNone, text, ...buttons.map(button => `[${button.text}]`)].filter(part => part !== undefined && part.length > 0).join(" "));
}

function rowNamed(rows: readonly SharingRow[], name: string): SharingRow | undefined {
    return rows.find(row => row.name === name);
}

describe("what the panel says about sharing", () => {
    test("before the start: who can join, what they may do, that nothing is encrypted, every address, and the button", () => {
        const rows = rowsOf(NOT_SHARED);
        expect(textsOf(rows)).toEqual([
            "Share this project",
            "Other people on your network can join with a code.",
            "Editors can change every file, also code that runs on this computer. Invite only people you trust with your computer. Guests only look.",
            "The connection is not encrypted: share only on a network you trust.",
            "This computer's addresses: 192.168.1.20 (wlan0), 100.64.1.5 (tailscale0)",
            "[Start Sharing]",
        ]);
        expect(rowNamed(rows, "start")?.buttons[0].action).toEqual({kind: "change", request: {action: "start", projectId: FAKE_PROJECT_ID}});
        expect(rowNamed(rows, "encryption")?.tone).toBe("warning");
    });

    test("an address that the internet can reach says so on a line of its own, before the start and beside its copy buttons", () => {
        const addresses = [HOME_ADDRESS, INTERNET_ADDRESS, INTERNET_IPV6_ADDRESS];
        const before = rowsOf({...NOT_SHARED, addresses});
        expect([rowNamed(before, "addresses")?.text, rowNamed(before, "internet0")]).toEqual([
            "This computer's addresses: 192.168.1.20 (wlan0)",
            {name: "internet0", labelOrNone: undefined, text: "203.0.113.7 (eth0) can be reached from the internet.", tone: "warning", buttons: []},
        ]);
        const pageUrls = [PAGE, "http://203.0.113.7:8090/app/", "http://[2001:db8::7]:8090/app/"];
        const sharing = rowsOf({...NOT_SHARED, addresses, runningOrNull: {...fakeRunning(), pageUrls}});
        expect(["address0", "address1", "address2"].map(name => [rowNamed(sharing, name)?.labelOrNone, rowNamed(sharing, name)?.tone]))
            .toEqual([["Address", "text"], ["Internet address", "warning"], ["Internet address", "warning"]]);
    });

    test("names the terms the command line set", () => {
        const texts = textsOf(rowsOf({...NOT_SHARED, buildsAllowed: true, encrypted: true}));
        expect([texts.includes(EDITORS_CAN_BUILD), texts.includes(ENCRYPTED), texts.includes(NOT_ENCRYPTED)]).toEqual([true, true, false]);
        const sharing = textsOf(rowsOf({...SHARED, buildsAllowed: true, encrypted: true}));
        expect([sharing.includes(EDITORS_CAN_BUILD), sharing.includes(ENCRYPTED)]).toEqual([true, true]);
        expect(textsOf(rowsOf({...NOT_SHARED, addresses: [{host: "127.0.0.1", interfaceNameOrNull: "lo", reach: ShareReach.ThisComputer}]}))[1]).toBe(ONLY_THIS_COMPUTER_CAN_JOIN);
        const withoutAddress = textsOf(rowsOf({...NOT_SHARED, addresses: []}));
        expect([withoutAddress.includes(NO_ADDRESS), withoutAddress.includes(NETWORK_CAN_JOIN)]).toEqual([true, true]);
    });

    test("while it is shared: since when, the address, both codes with their end, and what each button does", () => {
        const rows = rowsOf(SHARED);
        expect(textsOf(rows)).toEqual([
            `Sharing "Marble" since 14:05 [Stop Sharing] [New Codes]`,
            `Address ${PAGE} [Copy] [Copy Invitation]`,
            "Editor code EDIT-CODE-1  one use, until 14:15 [Copy]",
            INVITE_TRUSTED_PEOPLE,
            "Guest code LOOK-CODE-1  one use, until 14:15 [Copy]",
            SHARING_GOES_ON,
        ]);
        expect(rowNamed(rows, "address0")?.buttons.map(({action}) => action.kind === "copy" ? action.text : action.kind)).toEqual([PAGE, `${PAGE}&pairing-code=EDIT-CODE-1`]);
        expect([rowNamed(rows, "editorCode"), rowNamed(rows, "guestCode")].map(row => row?.buttons.map(({action}) => action.kind === "copy" ? action.text : action.kind))).toEqual([["EDIT-CODE-1"], ["LOOK-CODE-1"]]);
        expect(rowNamed(rows, "sharing")?.buttons.map(({action}) => action)).toEqual([{kind: "stop"}, {kind: "change", request: {action: "replaceCodes"}}]);
    });

    test("the notice after a copy never holds a code", () => {
        const copied = rowsOf(SHARED).flatMap(({buttons}) => buttons).flatMap(({action}) => action.kind === "copy" ? [action.copied] : []);
        expect([copied.length, copied.some(text => text.includes("CODE-"))]).toEqual([4, false]);
    });

    test("with another project shared it says which one and offers to stop it, without its codes", () => {
        const rows = rowsOf({...NOT_SHARED, runningOrNull: {...fakeRunning(), projectId: "tanks", projectName: "Tanks"}});
        expect(textsOf(rows)).toEqual([SHARE_HEADING, `"Tanks" is shared since 14:05. Only one project can be shared at a time.`, "[Stop Sharing]"]);
    });

    test("a failure stands above what is known, a refusal says why, and a visitor sees nothing", () => {
        expect(rowsOf(NOT_SHARED, "port 8090 is taken")[0]).toEqual({name: "problem", labelOrNone: undefined, text: "port 8090 is taken", tone: "problem", buttons: []});
        expect(textsOf(sharingRows(OWNER, {...NOTHING_KNOWN, problemOrNone: "no answer"}))).toEqual([SHARE_HEADING, "no answer"]);
        expect(textsOf(sharingRows({kind: "refused", problem: SHARE_FROM_OUTER_EDITOR}, NOTHING_KNOWN))).toEqual([SHARE_HEADING, SHARE_FROM_OUTER_EDITOR]);
        expect([sharingRows(VISITOR, {stateOrNone: SHARED, problemOrNone: undefined, changing: false}), sharingRows(OWNER, NOTHING_KNOWN)]).toEqual([[], []]);
    });
});
