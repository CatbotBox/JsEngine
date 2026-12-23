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
import {CollabRole} from "../project/collabProtocol";
import type {NetworkTransportAcceptor} from "../../engine/network";
import {HttpError} from "./httpError";
import {LOOPBACK_HOSTNAMES} from "./projectServer";
import type {ProjectAccess, ProjectServer, SharedBuilds} from "./projectServer";
import {requestTextWithin} from "./requestBodies";
import type {RequestBodyLimits} from "./requestBodies";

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
    readonly onPairingCode?: (issued: IssuedPairingCode, renewal: PairingCodeRenewal, role: CollabRole) => void;
    readonly onPaired?: (clientAddress: string, role: CollabRole) => void;
    readonly nowMs?: () => number;
    readonly randomBytes?: (count: number) => Uint8Array;
    readonly isLocalAddress?: (address: string) => boolean;
    readonly pairingBodyTimeLimitMs?: number;
}

const MS_PER_MINUTE = 60_000;

export const PAIRING_CODE_LIFETIME_MINUTES = 10;
export const PAIRING_CODE_LIFETIME_MS = PAIRING_CODE_LIFETIME_MINUTES * MS_PER_MINUTE;
export const PAIRING_CODE_GROUPS = 3;
export const PAIRING_CODE_GROUP_LENGTH = 4;
export const PAIRING_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const MAX_WRONG_CODES = 5;
export const MAX_PAIRING_BODY_BYTES = 4096;
export const PAIRING_BODY_TIME_LIMIT_MS = 10_000;
export const PAIRING_CODE_SEPARATOR = "-";
export const UNPAIRED_CLIENT = "pair first: this project is shared with other machines; POST /__project/pair {\"code\": \"<the owner's pairing code>\"} and send the token it returns as Authorization: Bearer <token>";
export const WRONG_PAIRING_CODE = "that pairing code is wrong, already used or expired; ask the owner for the code jsengine edit printed last";
export const PAIRING_ROLES: readonly CollabRole[] = [CollabRole.Editor, CollabRole.Guest];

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

function typedCodeOf(text: string): string | undefined {
    try {
        const body = JSON.parse(text) as unknown;
        if (typeof body !== "object" || body === null) return undefined;
        const code = (body as {readonly [key: string]: unknown})[CODE_FIELD];
        return typeof code === "string" ? code : undefined;
    } catch {
        return undefined;
    }
}

export class ProjectShare {
    private readonly tokens = new Map<string, CollabRole>();
    private readonly issued = new Map<CollabRole, IssuedPairingCode>();
    private readonly nowMs: () => number;
    private readonly random: (count: number) => Uint8Array;
    private readonly isLocalAddress: (address: string) => boolean;
    private readonly pairingBodyLimits: RequestBodyLimits;
    private wrongCodes = 0;

    public constructor(private readonly options: ProjectShareOptions) {
        this.nowMs = options.nowMs ?? Date.now;
        this.random = options.randomBytes ?? nodeRandomBytes;
        this.isLocalAddress = options.isLocalAddress ?? isLoopbackAddress;
        this.pairingBodyLimits = {maxBytes: MAX_PAIRING_BODY_BYTES, timeLimitMs: options.pairingBodyTimeLimitMs ?? PAIRING_BODY_TIME_LIMIT_MS};
        for (const role of PAIRING_ROLES) this.issued.set(role, this.issue());
    }

    public get pairingCode(): IssuedPairingCode {
        return this.pairingCodeOf(CollabRole.Editor);
    }

    public get guestPairingCode(): IssuedPairingCode {
        return this.pairingCodeOf(CollabRole.Guest);
    }

    public pairingCodeOf(role: CollabRole): IssuedPairingCode {
        return this.issued.get(role)!;
    }

    public get projectId(): string {
        return this.options.projectId;
    }

    public async handle(request: Request, clientAddress: string): Promise<Response> {
        const url = new URL(request.url);
        if (this.isLocalClient(url, clientAddress)) return await this.options.server.handle(request);
        if (url.pathname === PROJECT_API_PREFIX + PROJECT_PAIR_ROUTE) return await this.pairOrRefuse(request, clientAddress);
        const access = this.accessOf(request, url);
        if (access === undefined) return this.unpaired();
        return await this.options.server.handle(request, access);
    }

    public sessionJoin(request: Request, clientAddress: string): NetworkTransportAcceptor | Response {
        const url = new URL(request.url);
        if (this.isLocalClient(url, clientAddress)) return this.options.server.sessionJoin(request);
        const access = this.accessOf(request, url);
        if (access === undefined) return this.unpaired();
        return this.options.server.sessionJoin(request, access);
    }

    private accessOf(request: Request, url: URL): ProjectAccess | undefined {
        const token = bearerTokenOf(request, url);
        const role = token === undefined ? undefined : this.tokens.get(token);
        return role === undefined ? undefined : {kind: "shared", projectId: this.options.projectId, builds: this.options.builds, role};
    }

    private unpaired(): Response {
        return failure(HTTP_UNAUTHORIZED, UNPAIRED_CLIENT, {"WWW-Authenticate": BEARER_SCHEME});
    }

    private isLocalClient(url: URL, clientAddress: string): boolean {
        return this.isLocalAddress(clientAddress) && LOOPBACK_HOSTNAMES.includes(url.hostname);
    }

    private async pairOrRefuse(request: Request, clientAddress: string): Promise<Response> {
        try {
            return await this.pair(request, clientAddress);
        } catch (error) {
            if (error instanceof HttpError) return failure(error.status, error.message);
            throw error;
        }
    }

    private async pair(request: Request, clientAddress: string): Promise<Response> {
        if (request.method !== PAIR_METHOD) return failure(HTTP_METHOD_NOT_ALLOWED, `${request.method} is not allowed here; use ${PAIR_METHOD}`);
        const typed = typedCodeOf(await requestTextWithin(request, this.pairingBodyLimits));
        if (typed === undefined) return failure(HTTP_BAD_REQUEST, `send {"${CODE_FIELD}": "<pairing code>"} as JSON`);
        for (const role of PAIRING_ROLES) if (this.nowMs() >= this.pairingCodeOf(role).expiresAtMs) this.renew(role, "expired");
        const normalized = normalizedPairingCode(typed);
        const role = PAIRING_ROLES.find(candidate => this.pairingCodeOf(candidate).code === normalized);
        if (role === undefined) return this.wrongCode();
        const token = Buffer.from(this.random(TOKEN_BYTES)).toString(BASE64_URL);
        this.tokens.set(token, role);
        this.wrongCodes = 0;
        this.renew(role, "used");
        this.options.onPaired?.(clientAddress, role);
        const result: PairResult = {token};
        return json(result, HTTP_OK);
    }

    private wrongCode(): Response {
        this.wrongCodes++;
        if (this.wrongCodes >= MAX_WRONG_CODES) {
            this.wrongCodes = 0;
            for (const role of PAIRING_ROLES) this.renew(role, "guessed");
        }
        return failure(HTTP_FORBIDDEN, WRONG_PAIRING_CODE);
    }

    private renew(role: CollabRole, reason: PairingCodeRenewal): void {
        const issued = this.issue();
        this.issued.set(role, issued);
        this.options.onPairingCode?.(issued, reason, role);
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
