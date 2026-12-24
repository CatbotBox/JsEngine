import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import {CollabRole} from "../project/collabProtocol";
import {FINGERPRINT_PARAMETER} from "../project/projectServerApi";
import {requestedRenderBackend} from "./pageBackend";
import {SharedBuilds} from "./projectServer";
import {PAIRING_CODE_LIFETIME_MINUTES, shownPairingCode} from "./projectShare";
import type {IssuedPairingCode, PairingCodeRenewal} from "./projectShare";
import {TakenPort} from "./projectSharingControl";
import type {ProjectSharingControl} from "./projectSharingControl";

const TERMINAL_BACKEND: RenderBackendKind = "cells";
const TERMINAL_EDITOR_OPTION = "--target terminal";
const WINDOW_EDITOR_OPTION = "--target window";
const ANY_EDITOR_OPTION = "--target terminal|window";

export const LaterPairingCodes = {
    Printed: "printed",
    InNetworkPanel: "inNetworkPanel",
} as const;

export type LaterPairingCodes = typeof LaterPairingCodes[keyof typeof LaterPairingCodes];

export interface ProjectSharingOutput {
    readonly print: (line: string) => void;
    readonly laterCodes: LaterPairingCodes;
}

export interface ShareBanner {
    readonly projectName: string;
    readonly baseUrls: readonly string[];
    readonly pagePathOrNone?: string;
    readonly code: IssuedPairingCode;
    readonly guestCode: IssuedPairingCode;
    readonly builds: SharedBuilds;
    readonly laterCodes: LaterPairingCodes;
    readonly fingerprintOrNone?: string;
}

const CODE_NAMES: Readonly<Record<CollabRole, string>> = {editor: "pairing code", guest: "guest code"};
const PAIRED_NAMES: Readonly<Record<CollabRole, string>> = {editor: "an editor", guest: "a read-only guest"};
const RENEWALS: Readonly<Record<PairingCodeRenewal, (codeName: string) => string>> = {
    used: codeName => `the last ${codeName} was used`,
    expired: codeName => `the last ${codeName} expired`,
    replaced: codeName => `the last ${codeName} was replaced`,
    guessed: () => "too many wrong pairing codes were tried",
};

function codeNote(laterCodes: LaterPairingCodes): string {
    const lifetime = `one use, for ${PAIRING_CODE_LIFETIME_MINUTES} minutes`;
    return laterCodes === LaterPairingCodes.Printed ? `${lifetime}; a new code prints here after each use` : `${lifetime}; the Network panel shows the next one`;
}

function securityLines(fingerprintOrNone: string | undefined): string[] {
    if (fingerprintOrNone !== undefined) {
        return [
            `  TLS:           HTTPS and WSS; certificate SHA-256 fingerprint ${fingerprintOrNone}`,
            `                 terminal and window editors pin it with --${FINGERPRINT_PARAMETER}; browsers must trust the certificate themselves`,
            "WARNING: a paired editor can change every file of the project, code included; guests only read.",
        ];
    }
    return [
        "WARNING: this traffic is not encrypted, and a paired editor can change every file of the project, code included.",
        "  Share on a trusted LAN only; from elsewhere, connect through an SSH tunnel or Tailscale, or put a TLS-terminating proxy in front.",
        "  For TLS here, pass --tls-cert <pem> --tls-key <pem> (a certificate from mkcert or your own CA; self-signed ones are pinned with --fingerprint).",
    ];
}

function otherEditorOptions(pagePathOrNone: string | undefined, builds: SharedBuilds): string {
    if (pagePathOrNone === undefined) return TERMINAL_EDITOR_OPTION;
    const backend = requestedRenderBackend(pagePathOrNone);
    if (builds === SharedBuilds.Allowed || backend === undefined) return ANY_EDITOR_OPTION;
    return `${backend === TERMINAL_BACKEND ? ANY_EDITOR_OPTION : WINDOW_EDITOR_OPTION} --backend ${backend}`;
}

export function shareBannerLines(banner: ShareBanner): string[] {
    const code = shownPairingCode(banner.code.code);
    const guestCode = shownPairingCode(banner.guestCode.code);
    const firstUrl = banner.baseUrls[0];
    const pagePath = banner.pagePathOrNone;
    const fingerprint = banner.fingerprintOrNone;
    const pin = fingerprint === undefined ? "" : ` --${FINGERPRINT_PARAMETER} ${fingerprint}`;
    return [
        `Sharing ${banner.projectName} with editors on other machines:`,
        ...(pagePath === undefined ? [] : banner.baseUrls.map(url => `  web editor:    ${url}/${pagePath}`)),
        `  other editors: jsengine edit ${otherEditorOptions(pagePath, banner.builds)} --connect ${firstUrl} --code ${code}${pin}`,
        `  pairing code:  ${code} (${codeNote(banner.laterCodes)})`,
        `  guest code:    ${guestCode} (read-only: a guest follows the session, chats and plays locally but changes nothing; ${codeNote(banner.laterCodes)})`,
        banner.builds === SharedBuilds.Allowed
            ? "  builds:        editors on other machines may build, generate and package (--share-builds)"
            : "  builds:        editors on other machines run this editor's last build; --share-builds lets them build",
        ...securityLines(fingerprint),
    ];
}

export function renewedCodeLine(issued: IssuedPairingCode, renewal: PairingCodeRenewal, role: CollabRole = CollabRole.Editor): string {
    const codeName = CODE_NAMES[role];
    return `${RENEWALS[renewal](codeName)}; new ${codeName}: ${shownPairingCode(issued.code)} (one use, for ${PAIRING_CODE_LIFETIME_MINUTES} minutes)`;
}

export function pairedLine(clientAddress: string, role: CollabRole): string {
    return `paired ${PAIRED_NAMES[role]} at ${clientAddress}`;
}

export async function shareAndPrint(control: ProjectSharingControl, projectFolder: string, {print, laterCodes}: ProjectSharingOutput): Promise<void> {
    const printsLater = laterCodes === LaterPairingCodes.Printed;
    const {projectName, baseUrls, fingerprintOrNone} = await control.start({
        projectFolder,
        takenPort: TakenPort.Refuses,
        onPairingCode: printsLater ? (issued, renewal, role) => print(renewedCodeLine(issued, renewal, role)) : undefined,
        onPaired: printsLater ? (address, role) => print(pairedLine(address, role)) : undefined,
    });
    const {editor, guest} = control.currentCodes();
    const {pagePathOrNone, builds} = control.terms;
    for (const line of shareBannerLines({projectName, baseUrls, pagePathOrNone, code: editor, guestCode: guest, builds, laterCodes, fingerprintOrNone})) print(line);
}
