import {readFile} from "fs/promises";
import {DEFAULT_SHARE_HOST, DEFAULT_SHARE_PORT} from "../project/projectServerApi";
import {SharedBuilds} from "./projectServer";
import type {ShareTlsCredentials} from "./projectShareListener";

export {DEFAULT_SHARE_HOST, DEFAULT_SHARE_PORT};

export interface ShareTlsFiles {
    readonly certificatePath: string;
    readonly privateKeyPath: string;
}

export interface ShareTerms {
    readonly host: string;
    readonly port: number;
    readonly builds: SharedBuilds;
    readonly pagePathOrNone?: string;
    readonly tlsOrNone?: ShareTlsFiles;
}

export interface EditorSharing {
    readonly terms: ShareTerms;
    readonly sharedFolderOrNone?: string;
}

const HOST_FLAG = "share-host";
const PORT_FLAG = "share-port";
const BUILDS_FLAG = "share-builds";
const PROJECT_FLAG = "share-project";
const PAGE_FLAG = "share-page";
const TLS_CERT_FLAG = "share-tls-cert";
const TLS_KEY_FLAG = "share-tls-key";
const UTF8 = "utf8";

function flag(name: string, valueOrNone: string | undefined): string[] {
    return valueOrNone === undefined ? [] : [`--${name}=${valueOrNone}`];
}

export function sharingFlags({terms, sharedFolderOrNone}: EditorSharing): string[] {
    return [
        ...flag(HOST_FLAG, terms.host),
        ...flag(PORT_FLAG, String(terms.port)),
        ...flag(BUILDS_FLAG, terms.builds),
        ...flag(PAGE_FLAG, terms.pagePathOrNone),
        ...flag(TLS_CERT_FLAG, terms.tlsOrNone?.certificatePath),
        ...flag(TLS_KEY_FLAG, terms.tlsOrNone?.privateKeyPath),
        ...flag(PROJECT_FLAG, sharedFolderOrNone),
    ];
}

export function sharingOfFlags(valueOf: (name: string) => string | undefined): EditorSharing | undefined {
    const port = valueOf(PORT_FLAG);
    if (port === undefined) return undefined;
    const pagePathOrNone = valueOf(PAGE_FLAG);
    const certificatePath = valueOf(TLS_CERT_FLAG), privateKeyPath = valueOf(TLS_KEY_FLAG);
    const sharedFolderOrNone = valueOf(PROJECT_FLAG);
    return {
        terms: {
            host: valueOf(HOST_FLAG) ?? DEFAULT_SHARE_HOST,
            port: Number(port),
            builds: valueOf(BUILDS_FLAG) === SharedBuilds.Allowed ? SharedBuilds.Allowed : SharedBuilds.Refused,
            ...(pagePathOrNone === undefined ? {} : {pagePathOrNone}),
            ...(certificatePath === undefined || privateKeyPath === undefined ? {} : {tlsOrNone: {certificatePath, privateKeyPath}}),
        },
        ...(sharedFolderOrNone === undefined ? {} : {sharedFolderOrNone}),
    };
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
