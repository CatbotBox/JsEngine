import {join} from "path";
import {SHARE_BUILDS_FLAG, SHARE_HOST_FLAG, SHARE_PORT_FLAG, SHARE_TLS_CERT_FLAG, SHARE_TLS_KEY_FLAG, SharedBuilds} from "../../editor/desktop";
import type {ShareTlsFiles} from "../../editor/desktop";
import {NESTED_PROJECT_PARAMETER} from "../../editor/model/editorNesting";
import {CONNECT_PARAMETER, FINGERPRINT_PARAMETER, PAIRING_CODE_PARAMETER, PROJECT_QUERY_PARAMETER} from "../../editor/project/projectServerApi";
import {runWithInheritedStdio} from "./inheritedProcess";

export interface TerminalEditorSharing {
    readonly host: string;
    readonly port: number;
    readonly builds: SharedBuilds;
    readonly tlsOrNone?: ShareTlsFiles;
}

export interface TerminalEditorConnection {
    readonly url: string;
    readonly pairingCodeOrNone?: string;
    readonly fingerprintOrNone?: string;
}

export const TERMINAL_EDITOR_MAIN = join(__dirname, "terminalEditorMain.ts");
export const TERMINAL_EDITOR_NEEDS_BUN = "the terminal editor runs under bun only: it runs the project as a web worker bundle, which node's worker_threads cannot load, and builds it with bun; drop --node";

const PROJECT_FLAG = `--${PROJECT_QUERY_PARAMETER}`;
const NESTED_PROJECT_FLAG = `--${NESTED_PROJECT_PARAMETER}`;
const START_FIX = "check that bun can start";
const NO_ARGUMENTS: readonly string[] = [];

function flagArguments(flag: string, valueOrNone: string | undefined): string[] {
    return valueOrNone === undefined ? [] : [flag, valueOrNone];
}

export function terminalSharingArguments(sharing: TerminalEditorSharing): string[] {
    const tls = sharing.tlsOrNone;
    return [
        `--${SHARE_HOST_FLAG}`, sharing.host, `--${SHARE_PORT_FLAG}`, String(sharing.port),
        ...(sharing.builds === SharedBuilds.Allowed ? [`--${SHARE_BUILDS_FLAG}`] : []),
        ...flagArguments(`--${SHARE_TLS_CERT_FLAG}`, tls?.certificatePath),
        ...flagArguments(`--${SHARE_TLS_KEY_FLAG}`, tls?.privateKeyPath),
    ];
}

export function terminalConnectionArguments(connection: TerminalEditorConnection): string[] {
    return [
        `--${CONNECT_PARAMETER}`, connection.url,
        ...flagArguments(`--${PAIRING_CODE_PARAMETER}`, connection.pairingCodeOrNone),
        ...flagArguments(`--${FINGERPRINT_PARAMETER}`, connection.fingerprintOrNone),
    ];
}

export function terminalEditorCommand(editedProjectPathOrNone: string | undefined, nestedProjectPathOrNone?: string, remoteArguments: readonly string[] = NO_ARGUMENTS): string[] {
    return [process.execPath, TERMINAL_EDITOR_MAIN, ...flagArguments(PROJECT_FLAG, editedProjectPathOrNone), ...flagArguments(NESTED_PROJECT_FLAG, nestedProjectPathOrNone), ...remoteArguments];
}

export async function launchTerminalEditor(editedProjectPathOrNone: string | undefined, nestedProjectPathOrNone?: string, remoteArguments: readonly string[] = NO_ARGUMENTS): Promise<number> {
    return await runWithInheritedStdio(terminalEditorCommand(editedProjectPathOrNone, nestedProjectPathOrNone, remoteArguments), START_FIX);
}
