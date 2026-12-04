import {networkInterfaces} from "os";
import type {NetworkInterfaceInfo} from "os";
import {basename} from "path";
import {DEFAULT_SHARE_HOST, DEFAULT_SHARE_PORT} from "../project/projectServerApi";
import type {ProjectServer} from "./projectServer";
import {SharedBuilds} from "./projectServer";
import {PAIRING_CODE_LIFETIME_MINUTES, ProjectShare, shownPairingCode} from "./projectShare";
import type {IssuedPairingCode, PairingCodeRenewal} from "./projectShare";
import {listenForSharedEditors} from "./projectShareListener";
import type {ShareListener, SiteResponder} from "./projectShareListener";

export {DEFAULT_SHARE_HOST, DEFAULT_SHARE_PORT};

export const SHARE_HOST_FLAG = "share-host";
export const SHARE_PORT_FLAG = "share-port";
export const SHARE_BUILDS_FLAG = "share-builds";
export const SHARE_PROJECT_FLAG = "share-project";
export const SHARE_PAGE_FLAG = "share-page";

export const LaterPairingCodes = {
    Printed: "printed",
    OnRestart: "onRestart",
} as const;

export type LaterPairingCodes = typeof LaterPairingCodes[keyof typeof LaterPairingCodes];

export interface ProjectSharingSettings {
    readonly host: string;
    readonly port: number;
    readonly builds: SharedBuilds;
    readonly projectFolder: string;
    readonly pagePathOrNone?: string;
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
    readonly builds: SharedBuilds;
    readonly laterCodes: LaterPairingCodes;
}

export interface StartedProjectSharing {
    readonly share: ProjectShare;
    readonly listener: ShareListener;
    readonly baseUrls: readonly string[];
}

const ALL_IPV4_INTERFACES = "0.0.0.0";
const ALL_IPV6_INTERFACES = "::";
const IPV4_FAMILY = "IPv4";
const IPV6_SEPARATOR = ":";
const RENEWALS: Readonly<Record<PairingCodeRenewal, string>> = {
    used: "the last pairing code was used",
    expired: "someone tried the expired pairing code",
    guessed: "too many wrong pairing codes were tried",
};

function hostInUrl(host: string): string {
    return host.includes(IPV6_SEPARATOR) ? `[${host}]` : host;
}

export function shareBaseUrls(host: string, port: number, interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces()): string[] {
    if (host !== ALL_IPV4_INTERFACES && host !== ALL_IPV6_INTERFACES) return [`http://${hostInUrl(host)}:${port}`];
    const addresses = Object.values(interfaces).flatMap(entries => entries ?? []).filter(entry => entry.family === IPV4_FAMILY && !entry.internal).map(entry => entry.address);
    return addresses.length === 0 ? [`http://localhost:${port}`] : addresses.map(address => `http://${address}:${port}`);
}

function codeNote(laterCodes: LaterPairingCodes): string {
    const lifetime = `one use, for ${PAIRING_CODE_LIFETIME_MINUTES} minutes`;
    return laterCodes === LaterPairingCodes.Printed ? `${lifetime}; a new code prints here after each use` : `${lifetime}; restart with --share for a new code`;
}

export function shareBannerLines(banner: ShareBanner): string[] {
    const code = shownPairingCode(banner.code.code);
    const firstUrl = banner.baseUrls[0];
    const pagePath = banner.pagePathOrNone;
    return [
        `Sharing ${banner.projectName} with editors on other machines:`,
        ...(pagePath === undefined ? [] : banner.baseUrls.map(url => `  web editor:    ${url}/${pagePath}`)),
        `  other editors: jsengine edit --target terminal|window --connect ${firstUrl} --code ${code}`,
        `  pairing code:  ${code} (${codeNote(banner.laterCodes)})`,
        banner.builds === SharedBuilds.Allowed
            ? "  builds:        editors on other machines may build, generate and package (--share-builds)"
            : "  builds:        editors on other machines run this editor's last build; --share-builds lets them build",
        "WARNING: this traffic is not encrypted, and a paired editor can change every file of the project, code included.",
        "  Share on a trusted LAN only; from elsewhere, connect through an SSH tunnel or Tailscale, or put a TLS-terminating proxy in front.",
    ];
}

export function renewedCodeLine(issued: IssuedPairingCode, renewal: PairingCodeRenewal): string {
    return `${RENEWALS[renewal]}; new pairing code: ${shownPairingCode(issued.code)} (one use, for ${PAIRING_CODE_LIFETIME_MINUTES} minutes)`;
}

export async function startProjectSharing(server: ProjectServer, settings: ProjectSharingSettings, respondToSite: SiteResponder, output: ProjectSharingOutput): Promise<StartedProjectSharing> {
    const opened = await server.openProject(settings.projectFolder);
    const printsLater = output.laterCodes === LaterPairingCodes.Printed;
    const share = new ProjectShare({
        server,
        projectId: opened.id,
        builds: settings.builds,
        onPairingCode: printsLater ? (issued, renewal) => output.print(renewedCodeLine(issued, renewal)) : undefined,
        onPaired: printsLater ? address => output.print(`paired an editor at ${address}`) : undefined,
    });
    const listener = await listenForSharedEditors({host: settings.host, port: settings.port, share, respondToSite});
    server.shareProject(opened.id);
    const baseUrls = shareBaseUrls(settings.host, listener.port);
    const projectName = opened.validation.ok ? opened.validation.manifest.name : basename(opened.path);
    for (const line of shareBannerLines({projectName, baseUrls, pagePathOrNone: settings.pagePathOrNone, code: share.pairingCode, builds: settings.builds, laterCodes: output.laterCodes})) output.print(line);
    return {share, listener, baseUrls};
}
