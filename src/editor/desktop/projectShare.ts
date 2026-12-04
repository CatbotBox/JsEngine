import {randomBytes} from "crypto";
import {ISOLATION_HEADERS} from "../../hosts/desktop";
import {
    AUTHORIZATION_HEADER,
    BEARER_SCHEME,
    HTTP_UNAUTHORIZED,
    PROJECT_API_PREFIX,
    PROJECT_PAIR_ROUTE,
    SHARE_TOKEN_QUERY_PARAMETER,
} from "../project/projectServerApi";
import type {PairResult, ProjectApiError} from "../project/projectServerApi";
import type {CollabSessionJoin} from "../project/collabRoom";
import {LOOPBACK_HOSTNAMES} from "./projectServer";
import type {ProjectAccess, ProjectServer, SharedBuilds} from "./projectServer";

export type SharedProjectServer = Pick<ProjectServer, "handle" | "sessionJoin">;

export interface IssuedPairingCode {
    readonly code: string;
    readonly expiresAtMs: number;
}

export type PairingCodeRenewal = "used" | "expired" | "guessed";

export interface ProjectShareOptions {
    readonly server: SharedProjectServer;
    readonly projectId: string;
    readonly builds: SharedBuilds;
    readonly onPairingCode?: (issued: IssuedPairingCode, renewal: PairingCodeRenewal) => void;
    readonly onPaired?: (clientAddress: string) => void;
    readonly nowMs?: () => number;
    readonly randomBytes?: (count: number) => Uint8Array;
    readonly isLocalAddress?: (address: string) => boolean;
}

const MS_PER_MINUTE = 60_000;

export const PAIRING_CODE_LIFETIME_MINUTES = 10;
export const PAIRING_CODE_LIFETIME_MS = PAIRING_CODE_LIFETIME_MINUTES * MS_PER_MINUTE;
export const PAIRING_CODE_GROUPS = 3;
export const PAIRING_CODE_GROUP_LENGTH = 4;
export const PAIRING_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const MAX_WRONG_CODES = 5;
export const PAIRING_CODE_SEPARATOR = "-";
export const UNPAIRED_CLIENT = "pair first: this project is shared with other machines; POST /__project/pair {\"code\": \"<the owner's pairing code>\"} and send the token it returns as Authorization: Bearer <token>";
export const WRONG_PAIRING_CODE = "that pairing code is wrong, already used or expired; ask the owner for the code jsengine edit printed last";

const TOKEN_BYTES = 32;
const RANDOM_BYTE_VALUES = 256;
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_METHOD_NOT_ALLOWED = 405;
const PAIR_METHOD = "POST";
const CODE_FIELD = "code";
const IGNORED_CODE_CHARACTERS = /[\s-]+/g;
const IPV4_MAPPED_PREFIX = "::ffff:";
const IPV4_LOOPBACK_PREFIX = "127.";
const IPV6_LOOPBACK = "::1";
const JSON_CONTENT_TYPE = "application/json; charset=utf-8";
const NO_STORE = "no-store";
const BASE64_URL = "base64url";

function nodeRandomBytes(count: number): Uint8Array {
    return new Uint8Array(randomBytes(count));
}

export function isLoopbackAddress(address: string): boolean {
    const plain = address.startsWith(IPV4_MAPPED_PREFIX) ? address.slice(IPV4_MAPPED_PREFIX.length) : address;
    return plain === IPV6_LOOPBACK || plain.startsWith(IPV4_LOOPBACK_PREFIX);
}

export function normalizedPairingCode(typed: string): string {
    return typed.replace(IGNORED_CODE_CHARACTERS, "").toUpperCase();
}

export function shownPairingCode(code: string): string {
    const groups: string[] = [];
    for (let start = 0; start < code.length; start += PAIRING_CODE_GROUP_LENGTH) groups.push(code.slice(start, start + PAIRING_CODE_GROUP_LENGTH));
    return groups.join(PAIRING_CODE_SEPARATOR);
}

function json(value: unknown, status: number, extraHeaders: Readonly<Record<string, string>> = {}): Response {
    return new Response(JSON.stringify(value), {status, headers: {...ISOLATION_HEADERS, "Content-Type": JSON_CONTENT_TYPE, "Cache-Control": NO_STORE, ...extraHeaders}});
}

function failure(status: number, message: string, extraHeaders: Readonly<Record<string, string>> = {}): Response {
    const body: ProjectApiError = {error: message};
    return json(body, status, extraHeaders);
}

function bearerTokenOf(request: Request, url: URL): string | undefined {
    const header = request.headers.get(AUTHORIZATION_HEADER);
    const prefix = `${BEARER_SCHEME} `;
    if (header !== null && header.startsWith(prefix)) return header.slice(prefix.length).trim();
    return url.searchParams.get(SHARE_TOKEN_QUERY_PARAMETER) ?? undefined;
}

async function typedCodeOf(request: Request): Promise<string | undefined> {
    try {
        const body = JSON.parse(await request.text()) as unknown;
        if (typeof body !== "object" || body === null) return undefined;
        const code = (body as {readonly [key: string]: unknown})[CODE_FIELD];
        return typeof code === "string" ? code : undefined;
    } catch {
        return undefined;
    }
}

export class ProjectShare {
    private readonly tokens = new Set<string>();
    private readonly access: ProjectAccess;
    private readonly nowMs: () => number;
    private readonly random: (count: number) => Uint8Array;
    private readonly isLocalAddress: (address: string) => boolean;
    private issued: IssuedPairingCode;
    private wrongCodes = 0;

    public constructor(private readonly options: ProjectShareOptions) {
        this.access = {kind: "shared", projectId: options.projectId, builds: options.builds};
        this.nowMs = options.nowMs ?? Date.now;
        this.random = options.randomBytes ?? nodeRandomBytes;
        this.isLocalAddress = options.isLocalAddress ?? isLoopbackAddress;
        this.issued = this.issue();
    }

    public get pairingCode(): IssuedPairingCode {
        return this.issued;
    }

    public get projectId(): string {
        return this.options.projectId;
    }

    public async handle(request: Request, clientAddress: string): Promise<Response> {
        const url = new URL(request.url);
        if (this.isLocalClient(url, clientAddress)) return await this.options.server.handle(request);
        if (url.pathname === PROJECT_API_PREFIX + PROJECT_PAIR_ROUTE) return await this.pair(request, clientAddress);
        if (!this.holdsToken(request, url)) return this.unpaired();
        return await this.options.server.handle(request, this.access);
    }

    public sessionJoin(request: Request, clientAddress: string): CollabSessionJoin | Response {
        const url = new URL(request.url);
        if (this.isLocalClient(url, clientAddress)) return this.options.server.sessionJoin(request);
        if (!this.holdsToken(request, url)) return this.unpaired();
        return this.options.server.sessionJoin(request, this.access);
    }

    private holdsToken(request: Request, url: URL): boolean {
        const token = bearerTokenOf(request, url);
        return token !== undefined && this.tokens.has(token);
    }

    private unpaired(): Response {
        return failure(HTTP_UNAUTHORIZED, UNPAIRED_CLIENT, {"WWW-Authenticate": BEARER_SCHEME});
    }

    private isLocalClient(url: URL, clientAddress: string): boolean {
        return this.isLocalAddress(clientAddress) && LOOPBACK_HOSTNAMES.includes(url.hostname);
    }

    private async pair(request: Request, clientAddress: string): Promise<Response> {
        if (request.method !== PAIR_METHOD) return failure(HTTP_METHOD_NOT_ALLOWED, `${request.method} is not allowed here; use ${PAIR_METHOD}`);
        const typed = await typedCodeOf(request);
        if (typed === undefined) return failure(HTTP_BAD_REQUEST, `send {"${CODE_FIELD}": "<pairing code>"} as JSON`);
        if (this.nowMs() >= this.issued.expiresAtMs) this.renew("expired");
        if (normalizedPairingCode(typed) !== this.issued.code) return this.wrongCode();
        const token = Buffer.from(this.random(TOKEN_BYTES)).toString(BASE64_URL);
        this.tokens.add(token);
        this.wrongCodes = 0;
        this.renew("used");
        this.options.onPaired?.(clientAddress);
        const result: PairResult = {token};
        return json(result, HTTP_OK);
    }

    private wrongCode(): Response {
        this.wrongCodes++;
        if (this.wrongCodes >= MAX_WRONG_CODES) {
            this.wrongCodes = 0;
            this.renew("guessed");
        }
        return failure(HTTP_FORBIDDEN, WRONG_PAIRING_CODE);
    }

    private renew(reason: PairingCodeRenewal): void {
        this.issued = this.issue();
        this.options.onPairingCode?.(this.issued, reason);
    }

    private issue(): IssuedPairingCode {
        const length = PAIRING_CODE_GROUPS * PAIRING_CODE_GROUP_LENGTH;
        const alphabet = PAIRING_CODE_ALPHABET;
        const usableBytes = RANDOM_BYTE_VALUES - RANDOM_BYTE_VALUES % alphabet.length;
        let code = "";
        while (code.length < length) {
            for (const byte of this.random(length)) {
                if (byte < usableBytes && code.length < length) code += alphabet[byte % alphabet.length];
            }
        }
        return {code, expiresAtMs: this.nowMs() + PAIRING_CODE_LIFETIME_MS};
    }
}
