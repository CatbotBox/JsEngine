import {JSON_CONTENT_TYPE} from "../../engine/leaderboards";

export const OnlineStatus = {
    Ok: 200,
    BadRequest: 400,
    Forbidden: 403,
    NotFound: 404,
    MethodNotAllowed: 405,
    RequestTimeout: 408,
    Conflict: 409,
    ContentTooLarge: 413,
    UnsupportedMediaType: 415,
    UpgradeRequired: 426,
    TooManyRequests: 429,
    ServiceUnavailable: 503,
} as const;

export type OnlineStatus = typeof OnlineStatus[keyof typeof OnlineStatus];

export type HeaderValues = Readonly<Record<string, string>>;

export const POST_METHOD = "POST";
export const HEAD_METHOD = "HEAD";
export const READING_METHODS: readonly string[] = ["GET", HEAD_METHOD];

const NO_HEADERS: HeaderValues = {};
const METHOD_SEPARATOR = ", ";
const CLOSE_CONNECTION: HeaderValues = {Connection: "close"};
const ANSWER_HEADERS: HeaderValues = {"Content-Type": JSON_CONTENT_TYPE, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"};

export class OnlineRefusal extends Error {
    public constructor(public readonly status: OnlineStatus, sentence: string, public readonly headers: HeaderValues = NO_HEADERS) {
        super(sentence);
    }

    public get answer(): object {
        return {error: this.message};
    }
}

export function notFound(): OnlineRefusal {
    return new OnlineRefusal(OnlineStatus.NotFound, "There is nothing at this address.");
}

function methodNotAllowed(allowed: readonly string[]): OnlineRefusal {
    return new OnlineRefusal(OnlineStatus.MethodNotAllowed, "This address does not take this kind of request.", {Allow: allowed.join(METHOD_SEPARATOR)});
}

export function requireMethod(method: string, allowed: readonly string[]): void {
    if (!allowed.includes(method)) throw methodNotAllowed(allowed);
}

export function tooManyRequests(secondsToWait: number): OnlineRefusal {
    return new OnlineRefusal(OnlineStatus.TooManyRequests, "There were too many requests; try again later.", {"Retry-After": String(secondsToWait)});
}

export function unavailable(): OnlineRefusal {
    return new OnlineRefusal(OnlineStatus.ServiceUnavailable, "The scores can't be reached right now.");
}

function jsonResponse(method: string, status: OnlineStatus, value: object, headers: HeaderValues): Response {
    const text = JSON.stringify(value), allHeaders = {...headers, ...ANSWER_HEADERS};
    if (method === HEAD_METHOD) return new Response(null, {status, headers: {...allHeaders, "Content-Length": String(Buffer.byteLength(text))}});
    return new Response(text, {status, headers: allHeaders});
}

export function answerOf(method: string, value: object, siteHeaders: HeaderValues): Response {
    return jsonResponse(method, OnlineStatus.Ok, value, siteHeaders);
}

export function refusalAnswerOf(method: string, {status, answer, headers}: OnlineRefusal, siteHeaders: HeaderValues): Response {
    return jsonResponse(method, status, answer, {...siteHeaders, ...headers, ...CLOSE_CONNECTION});
}
