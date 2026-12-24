import {PAIRING_CODE_PARAMETER} from "../project/projectServerApi";
import {ShareReach} from "../project/sharingApi";
import type {RunningSharingState, ShareAddress, SharingRequest, SharingState, ShownPairingCode} from "../project/sharingApi";
import {chatTimeText} from "./collabChat";
import type {ProjectSharingView} from "./projectSharing";
import type {ProjectSharingAccess} from "./projectSharingAccess";

export type SharingTone = "text" | "note" | "warning" | "problem";

export type SharingAction =
    | {readonly kind: "change"; readonly request: SharingRequest}
    | {readonly kind: "stop"}
    | {readonly kind: "copy"; readonly text: string; readonly copied: string};

export interface SharingButton {
    readonly name: string;
    readonly text: string;
    readonly action: SharingAction;
    readonly primary: boolean;
}

export interface SharingRow {
    readonly name: string;
    readonly labelOrNone: string | undefined;
    readonly text: string;
    readonly tone: SharingTone;
    readonly buttons: readonly SharingButton[];
}

export const SHARE_HEADING = "Share this project";
export const START_SHARING = "Start Sharing";
export const STOP_SHARING = "Stop Sharing";
export const NEW_CODES = "New Codes";
export const NETWORK_CAN_JOIN = "Other people on your network can join with a code.";
export const ONLY_THIS_COMPUTER_CAN_JOIN = "Only this computer can join, with a code.";
export const INVITE_TRUSTED_PEOPLE = "Invite only people you trust with your computer.";
export const EDITORS_ARE_TRUSTED = `Editors can change every file, also code that runs on this computer. ${INVITE_TRUSTED_PEOPLE} Guests only look.`;
export const EDITORS_CAN_BUILD = "Editors can also start builds on this computer (--share-builds).";
export const NOT_ENCRYPTED = "The connection is not encrypted: share only on a network you trust.";
export const ENCRYPTED = "The connection is encrypted.";
export const NO_ADDRESS = "This computer has no network address now.";
export const SHARING_GOES_ON = "Sharing goes on until you stop it or jsengine edit ends; closing a browser tab does not end it. Each code lets one person in, then the next one appears here.";

const NO_ROWS: readonly SharingRow[] = [];
const NO_BUTTONS: readonly SharingButton[] = [];
const STOP_BUTTON: SharingButton = {name: "stop", text: STOP_SHARING, action: {kind: "stop"}, primary: false};
const ADDRESS_SEPARATOR = ", ";
const IPV6_SEPARATOR = ":";

function line(name: string, text: string, tone: SharingTone, buttons: readonly SharingButton[] = NO_BUTTONS): SharingRow {
    return {name, labelOrNone: undefined, text, tone, buttons};
}

function changeButton(name: string, text: string, request: SharingRequest): SharingButton {
    return {name, text, action: {kind: "change", request}, primary: request.action === "start"};
}

function copyButton(name: string, text: string, copiedText: string, copied: string): SharingButton {
    return {name, text, action: {kind: "copy", text: copiedText, copied}, primary: false};
}

function addressText({host, interfaceNameOrNull}: ShareAddress): string {
    return interfaceNameOrNull === null ? host : `${host} (${interfaceNameOrNull})`;
}

function internetWarning(address: ShareAddress, index: number): SharingRow {
    return line(`internet${index}`, `${addressText(address)} can be reached from the internet.`, "warning");
}

function addressRows(addresses: readonly ShareAddress[]): readonly SharingRow[] {
    if (addresses.length === 0) return [line("addresses", NO_ADDRESS, "warning")];
    const near = addresses.filter(address => address.reach !== ShareReach.Internet), fromInternet = addresses.filter(address => address.reach === ShareReach.Internet);
    const listed = near.length === 0 ? NO_ROWS : [line("addresses", `This computer's addresses: ${near.map(addressText).join(ADDRESS_SEPARATOR)}`, "text")];
    return [...listed, ...fromInternet.map(internetWarning)];
}

function whoCanJoin(addresses: readonly ShareAddress[]): string {
    return addresses.length > 0 && addresses.every(address => address.reach === ShareReach.ThisComputer) ? ONLY_THIS_COMPUTER_CAN_JOIN : NETWORK_CAN_JOIN;
}

function chosenTermRows({buildsAllowed, encrypted}: SharingState): readonly SharingRow[] {
    return [
        ...buildsAllowed ? [line("builds", EDITORS_CAN_BUILD, "warning")] : NO_ROWS,
        ...encrypted ? [line("encryption", ENCRYPTED, "text")] : NO_ROWS,
    ];
}

function rowsBeforeSharing(state: SharingState, projectId: string): readonly SharingRow[] {
    return [
        line("heading", SHARE_HEADING, "note"),
        line("who", whoCanJoin(state.addresses), "text"),
        line("trust", EDITORS_ARE_TRUSTED, "text"),
        ...chosenTermRows(state),
        ...state.encrypted ? NO_ROWS : [line("encryption", NOT_ENCRYPTED, "warning")],
        ...addressRows(state.addresses),
        line("start", "", "text", [changeButton("start", START_SHARING, {action: "start", projectId})]),
    ];
}

function invitationOf(pageUrl: string, editorCode: ShownPairingCode): string {
    const invitation = new URL(pageUrl);
    invitation.searchParams.set(PAIRING_CODE_PARAMETER, editorCode.code);
    return invitation.href;
}

function hostInUrl(host: string): string {
    return host.includes(IPV6_SEPARATOR) ? `[${host}]` : host;
}

function reachedFromInternet(pageUrl: string, addresses: readonly ShareAddress[]): boolean {
    const {hostname} = new URL(pageUrl);
    return addresses.some(({host, reach}) => reach === ShareReach.Internet && hostInUrl(host) === hostname);
}

function pageRow(pageUrl: string, index: number, running: RunningSharingState, state: SharingState): SharingRow {
    const warned = reachedFromInternet(pageUrl, state.addresses);
    return {
        name: `address${index}`,
        labelOrNone: warned ? "Internet address" : "Address",
        text: pageUrl,
        tone: warned ? "warning" : "text",
        buttons: [
            copyButton("copy", "Copy", pageUrl, "Copied the address"),
            copyButton("invite", "Copy Invitation", invitationOf(pageUrl, running.editorCode), "Copied an invitation for one editor: the address with the editor code in it"),
        ],
    };
}

function codeRow(name: string, label: string, shown: ShownPairingCode): SharingRow {
    return {name, labelOrNone: label, text: `${shown.code}  one use, until ${chatTimeText(shown.expiresAtMs)}`, tone: "text", buttons: [copyButton("copy", "Copy", shown.code, `Copied the ${label.toLowerCase()}`)]};
}

function rowsWhileSharing(state: SharingState, running: RunningSharingState): readonly SharingRow[] {
    return [
        line("sharing", `Sharing "${running.projectName}" since ${chatTimeText(running.startedAtMs)}`, "text", [
            STOP_BUTTON,
            changeButton("newCodes", NEW_CODES, {action: "replaceCodes"}),
        ]),
        ...running.pageUrls.map((pageUrl, index) => pageRow(pageUrl, index, running, state)),
        codeRow("editorCode", "Editor code", running.editorCode),
        line("trust", INVITE_TRUSTED_PEOPLE, "text"),
        codeRow("guestCode", "Guest code", running.guestCode),
        ...chosenTermRows(state),
        line("goesOn", SHARING_GOES_ON, "note"),
    ];
}

function rowsWhileAnotherIsShared(running: RunningSharingState): readonly SharingRow[] {
    const text = `"${running.projectName}" is shared since ${chatTimeText(running.startedAtMs)}. Only one project can be shared at a time.`;
    return [line("heading", SHARE_HEADING, "note"), line("other", text, "text"), line("stopOther", "", "text", [STOP_BUTTON])];
}

function stateRows(state: SharingState, projectId: string): readonly SharingRow[] {
    const running = state.runningOrNull;
    if (running === null) return rowsBeforeSharing(state, projectId);
    return running.projectId === projectId ? rowsWhileSharing(state, running) : rowsWhileAnotherIsShared(running);
}

export function sharingRows(access: ProjectSharingAccess, view: ProjectSharingView): readonly SharingRow[] {
    if (access.kind === "visitor") return NO_ROWS;
    if (access.kind === "refused") return [line("heading", SHARE_HEADING, "note"), line("problem", access.problem, "text")];
    const {stateOrNone, problemOrNone} = view;
    const problem = problemOrNone === undefined ? NO_ROWS : [line("problem", problemOrNone, "problem")];
    if (stateOrNone !== undefined) return [...problem, ...stateRows(stateOrNone, access.projectId)];
    return problemOrNone === undefined ? NO_ROWS : [line("heading", SHARE_HEADING, "note"), ...problem];
}
