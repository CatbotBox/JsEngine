import {readFile} from "fs/promises";
import {networkInterfaces} from "os";
import type {NetworkInterfaceInfo} from "os";
import {basename} from "path";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import {CollabRole} from "../project/collabProtocol";
import {DEFAULT_SHARE_HOST, DEFAULT_SHARE_PORT, FINGERPRINT_PARAMETER} from "../project/projectServerApi";
import {certificateFingerprint} from "./certificateFingerprints";
import {requestedRenderBackend} from "./pageBackend";
import type {ProjectServer} from "./projectServer";
import {SharedBuilds} from "./projectServer";
import {PAIRING_CODE_LIFETIME_MINUTES, ProjectShare, shownPairingCode} from "./projectShare";
import type {IssuedPairingCode, PairingCodeRenewal} from "./projectShare";
import {HTTP_SCHEME, HTTPS_SCHEME, listenForSharedEditors} from "./projectShareListener";
import type {ShareListener, ShareTlsCredentials, SiteResponder} from "./projectShareListener";

export {DEFAULT_SHARE_HOST, DEFAULT_SHARE_PORT};

export const SHARE_HOST_FLAG = "share-host";
export const SHARE_PORT_FLAG = "share-port";
export const SHARE_BUILDS_FLAG = "share-builds";
export const SHARE_PROJECT_FLAG = "share-project";
export const SHARE_PAGE_FLAG = "share-page";
export const SHARE_TLS_CERT_FLAG = "share-tls-cert";
export const SHARE_TLS_KEY_FLAG = "share-tls-key";

const TERMINAL_BACKEND: RenderBackendKind = "cells";
const TERMINAL_EDITOR_OPTION = "--target terminal";
const WINDOW_EDITOR_OPTION = "--target window";
const ANY_EDITOR_OPTION = "--target terminal|window";

export const LaterPairingCodes = {
    Printed: "printed",
    OnRestart: "onRestart",
} as const;

export type LaterPairingCodes = typeof LaterPairingCodes[keyof typeof LaterPairingCodes];

export interface ShareTlsFiles {
    readonly certificatePath: string;
    readonly privateKeyPath: string;
}

export interface ProjectSharingSettings {
    readonly host: string;
    readonly port: number;
    readonly builds: SharedBuilds;
    readonly projectFolder: string;
    readonly pagePathOrNone?: string;
    readonly tlsOrNone?: ShareTlsFiles;
}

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

export interface StartedProjectSharing {
    readonly share: ProjectShare;
    readonly listener: ShareListener;
    readonly baseUrls: readonly string[];
    readonly fingerprintOrNone: string | undefined;
}

const ALL_IPV4_INTERFACES = "0.0.0.0";
const ALL_IPV6_INTERFACES = "::";
const IPV4_FAMILY = "IPv4";
const IPV6_SEPARATOR = ":";
const UTF8 = "utf8";
const CODE_NAMES: Readonly<Record<CollabRole, string>> = {editor: "pairing code", guest: "guest code"};
const PAIRED_NAMES: Readonly<Record<CollabRole, string>> = {editor: "an editor", guest: "a read-only guest"};
const RENEWALS: Readonly<Record<PairingCodeRenewal, (codeName: string) => string>> = {
    used: codeName => `the last ${codeName} was used`,
    expired: codeName => `someone tried the expired ${codeName}`,
    guessed: () => "too many wrong pairing codes were tried",
};

function hostInUrl(host: string): string {
    return host.includes(IPV6_SEPARATOR) ? `[${host}]` : host;
}

export function shareBaseUrls(host: string, port: number, interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces(), scheme: string = HTTP_SCHEME): string[] {
    if (host !== ALL_IPV4_INTERFACES && host !== ALL_IPV6_INTERFACES) return [`${scheme}://${hostInUrl(host)}:${port}`];
    const addresses = Object.values(interfaces).flatMap(entries => entries ?? []).filter(entry => entry.family === IPV4_FAMILY && !entry.internal).map(entry => entry.address);
    return addresses.length === 0 ? [`${scheme}://localhost:${port}`] : addresses.map(address => `${scheme}://${address}:${port}`);
}

function codeNote(laterCodes: LaterPairingCodes): string {
    const lifetime = `one use, for ${PAIRING_CODE_LIFETIME_MINUTES} minutes`;
    return laterCodes === LaterPairingCodes.Printed ? `${lifetime}; a new code prints here after each use` : `${lifetime}; restart with --share for a new code`;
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

async function readFileNamed(path: string, label: string): Promise<string> {
    try {
        return await readFile(path, UTF8);
    } catch (error) {
        throw new Error(`could not read the TLS ${label} ${path}: ${error instanceof Error ? error.message : String(error)}`);
    }
}

export async function shareTlsCredentialsOf(files: ShareTlsFiles): Promise<ShareTlsCredentials> {
    return {certificate: await readFileNamed(files.certificatePath, "certificate"), privateKey: await readFileNamed(files.privateKeyPath, "private key")};
}

export async function startProjectSharing(server: ProjectServer, settings: ProjectSharingSettings, respondToSite: SiteResponder, output: ProjectSharingOutput): Promise<StartedProjectSharing> {
    const tlsFiles = settings.tlsOrNone;
    const tlsOrNone = tlsFiles === undefined ? undefined : await shareTlsCredentialsOf(tlsFiles);
    const fingerprintOrNone = tlsOrNone === undefined ? undefined : certificateFingerprint(tlsOrNone.certificate);
    const opened = await server.openProject(settings.projectFolder);
    const printsLater = output.laterCodes === LaterPairingCodes.Printed;
    const share = new ProjectShare({
        server,
        projectId: opened.id,
        builds: settings.builds,
        onPairingCode: printsLater ? (issued, renewal, role) => output.print(renewedCodeLine(issued, renewal, role)) : undefined,
        onPaired: printsLater ? (address, role) => output.print(pairedLine(address, role)) : undefined,
    });
    const listener = await listenForSharedEditors({host: settings.host, port: settings.port, share, respondToSite, tlsOrNone});
    server.shareProject(opened.id);
    const baseUrls = shareBaseUrls(settings.host, listener.port, networkInterfaces(), tlsOrNone === undefined ? HTTP_SCHEME : HTTPS_SCHEME);
    const projectName = opened.validation.ok ? opened.validation.manifest.name : basename(opened.path);
    const banner: ShareBanner = {
        projectName, baseUrls, pagePathOrNone: settings.pagePathOrNone, code: share.pairingCode, guestCode: share.guestPairingCode, builds: settings.builds, laterCodes: output.laterCodes, fingerprintOrNone,
    };
    for (const line of shareBannerLines(banner)) output.print(line);
    return {share, listener, baseUrls, fingerprintOrNone};
}
