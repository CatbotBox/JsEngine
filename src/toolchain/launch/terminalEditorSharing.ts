import {
    DEFAULT_SHARE_HOST,
    SHARE_BUILDS_FLAG,
    SHARE_HOST_FLAG,
    SHARE_PAGE_FLAG,
    SHARE_PORT_FLAG,
    SHARE_TLS_CERT_FLAG,
    SHARE_TLS_KEY_FLAG,
    SharedBuilds,
} from "../../editor/desktop";
import type {ProjectSharingSettings, ShareTlsFiles} from "../../editor/desktop";
import {PROJECT_QUERY_PARAMETER} from "../../editor/project/projectServerApi";
import type {LaunchParameters} from "../../engine/project/launchParameters";
import {distFileFor} from "../../hosts/desktop";

export type TerminalEditorSharing = Omit<ProjectSharingSettings, "projectFolder">;

function shareTlsOf(parameters: LaunchParameters): ShareTlsFiles | undefined {
    const certificatePath = parameters.get(SHARE_TLS_CERT_FLAG);
    const privateKeyPath = parameters.get(SHARE_TLS_KEY_FLAG);
    return certificatePath === undefined || privateKeyPath === undefined ? undefined : {certificatePath, privateKeyPath};
}

function builtPageOf(parameters: LaunchParameters, webDist: string): string | undefined {
    const page = parameters.get(SHARE_PAGE_FLAG);
    return page === undefined || distFileFor(webDist, `/${page}`) === undefined ? undefined : page;
}

export function terminalSharingArguments(sharing: TerminalEditorSharing): string[] {
    const {pagePathOrNone, tlsOrNone} = sharing;
    return [
        `--${SHARE_HOST_FLAG}`, sharing.host, `--${SHARE_PORT_FLAG}`, String(sharing.port),
        ...(pagePathOrNone === undefined ? [] : [`--${SHARE_PAGE_FLAG}`, pagePathOrNone]),
        ...(sharing.builds === SharedBuilds.Allowed ? [`--${SHARE_BUILDS_FLAG}`] : []),
        ...(tlsOrNone === undefined ? [] : [`--${SHARE_TLS_CERT_FLAG}`, tlsOrNone.certificatePath, `--${SHARE_TLS_KEY_FLAG}`, tlsOrNone.privateKeyPath]),
    ];
}

export function terminalSharingOf(parameters: LaunchParameters, webDist: string): ProjectSharingSettings | undefined {
    const port = parameters.get(SHARE_PORT_FLAG);
    const projectFolder = parameters.get(PROJECT_QUERY_PARAMETER);
    if (port === undefined || projectFolder === undefined) return undefined;
    const pagePathOrNone = builtPageOf(parameters, webDist);
    const tlsOrNone = shareTlsOf(parameters);
    return {
        host: parameters.get(SHARE_HOST_FLAG) ?? DEFAULT_SHARE_HOST,
        port: Number(port),
        builds: parameters.get(SHARE_BUILDS_FLAG) === undefined ? SharedBuilds.Refused : SharedBuilds.Allowed,
        projectFolder,
        ...(pagePathOrNone === undefined ? {} : {pagePathOrNone}),
        ...(tlsOrNone === undefined ? {} : {tlsOrNone}),
    };
}
