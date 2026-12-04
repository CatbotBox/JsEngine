import type {HttpFetch, HttpRequestInit, HttpResponseLike} from "./httpFetch";
import {
    AUTHORIZATION_HEADER,
    BEARER_SCHEME,
    isPairResult,
    PROJECT_PAIR_ROUTE,
    projectApiError,
    projectApiFailureOf,
    projectApiUrl,
    SHARE_TOKEN_QUERY_PARAMETER,
} from "./projectServerApi";
import type {PairRequest} from "./projectServerApi";
import type {StreamingFetch, StreamingResponse} from "./serverEvents";

export type ProjectServerFetch = HttpFetch & StreamingFetch;

export interface ShareTokenStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

export const SHARE_TOKENS_KEY = "jsengine.editor.shareTokens";

const JSON_HEADERS: Readonly<Record<string, string>> = {"Content-Type": "application/json"};
const RELATIVE_URL_BASE = "http://relative.invalid";
const NO_HEADERS: Readonly<Record<string, string>> = {};

type StoredTokens = Readonly<Record<string, string>>;

function storedTokens(storage: ShareTokenStorage | undefined): StoredTokens {
    try {
        const parsed = JSON.parse(storage?.getItem(SHARE_TOKENS_KEY) ?? "{}") as unknown;
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
        return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
    } catch {
        return {};
    }
}

function storeTokens(storage: ShareTokenStorage | undefined, tokens: StoredTokens): void {
    try {
        storage?.setItem(SHARE_TOKENS_KEY, JSON.stringify(tokens));
    } catch {
        return;
    }
}

function isAbsoluteUrl(url: string): boolean {
    try {
        new URL(url);
        return true;
    } catch {
        return false;
    }
}

export class ProjectServerAccess {
    public readonly fetch: ProjectServerFetch;
    private tokenOrNone: string | undefined;

    public constructor(private readonly unauthorizedFetch: ProjectServerFetch, public readonly origin: string, private readonly storage: ShareTokenStorage | undefined) {
        this.tokenOrNone = storedTokens(storage)[origin];
        this.fetch = async (url: string, init?: HttpRequestInit) => await this.unauthorizedFetch(url, this.authorizedInit(init)) as HttpResponseLike & StreamingResponse;
    }

    public get holdsToken(): boolean {
        return this.tokenOrNone !== undefined;
    }

    public async pair(code: string): Promise<void> {
        const body: PairRequest = {code};
        const response = await this.unauthorizedFetch(projectApiUrl(PROJECT_PAIR_ROUTE), {method: "POST", body: JSON.stringify(body), headers: JSON_HEADERS});
        const text = await response.text();
        if (!response.ok) {
            const failure = projectApiFailureOf(text, response.status);
            throw projectApiError(failure.message, failure);
        }
        const result = JSON.parse(text) as unknown;
        if (!isPairResult(result)) throw new Error(`the project server answered pairing with ${text}`);
        this.tokenOrNone = result.token;
        storeTokens(this.storage, {...storedTokens(this.storage), [this.origin]: result.token});
    }

    public forget(): void {
        if (this.tokenOrNone === undefined) return;
        this.tokenOrNone = undefined;
        storeTokens(this.storage, Object.fromEntries(Object.entries(storedTokens(this.storage)).filter(([origin]) => origin !== this.origin)));
    }

    public authorizedUrl(url: string): string {
        const token = this.tokenOrNone;
        if (token === undefined) return url;
        const absolute = isAbsoluteUrl(url);
        const parsed = new URL(url, RELATIVE_URL_BASE);
        parsed.searchParams.set(SHARE_TOKEN_QUERY_PARAMETER, token);
        return absolute ? parsed.href : `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }

    private authorizedInit(init: HttpRequestInit | undefined): HttpRequestInit | undefined {
        const token = this.tokenOrNone;
        if (token === undefined) return init;
        return {...init, headers: {...(init?.headers ?? NO_HEADERS), [AUTHORIZATION_HEADER]: `${BEARER_SCHEME} ${token}`}};
    }
}
