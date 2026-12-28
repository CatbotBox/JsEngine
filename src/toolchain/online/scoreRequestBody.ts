import {JSON_CONTENT_TYPE} from "../../engine/leaderboards";
import {receivedJsonOf} from "../../engine/network/receivedJson";
import {OnlineRefusal, OnlineStatus} from "./onlineAnswers";

const CONTENT_TYPE_HEADER = "content-type";
const CONTENT_LENGTH_HEADER = "content-length";
const PARAMETER_SEPARATOR = ";";
const UTF8 = "utf-8";
const FAIL_ON_INVALID_TEXT = {fatal: true} as const;
const TOO_LATE = "tooLate";

type BodyReader = ReadableStreamDefaultReader<Uint8Array>;

export interface JsonBodyTerms {
    readonly maxBytes: number;
    readonly deadlineMs: number;
    readonly unusable: () => OnlineRefusal;
}

function ignoreFailure(): void {
}

function tooLarge(): OnlineRefusal {
    return new OnlineRefusal(OnlineStatus.ContentTooLarge, "The request is too large.");
}

export function unusableScore(): OnlineRefusal {
    return new OnlineRefusal(OnlineStatus.BadRequest, "This is not a score that this leaderboard takes.");
}

export function requireJsonHeaders(headers: Headers, maxBytes: number): void {
    const [contentType] = (headers.get(CONTENT_TYPE_HEADER) ?? "").split(PARAMETER_SEPARATOR, 1);
    if (contentType.trim().toLowerCase() !== JSON_CONTENT_TYPE) throw new OnlineRefusal(OnlineStatus.UnsupportedMediaType, `A request is sent as ${JSON_CONTENT_TYPE}.`);
    if (Number(headers.get(CONTENT_LENGTH_HEADER) ?? 0) > maxBytes) throw tooLarge();
}

async function nextChunk(reader: BodyReader, tooLate: Promise<typeof TOO_LATE>, unusable: () => OnlineRefusal): Promise<Uint8Array | undefined> {
    const read = await Promise.race([reader.read().catch(() => {
        throw unusable();
    }), tooLate]);
    if (read === TOO_LATE) throw new OnlineRefusal(OnlineStatus.RequestTimeout, "The request took too long to arrive.");
    return read.done ? undefined : read.value;
}

async function chunksOf(reader: BodyReader, tooLate: Promise<typeof TOO_LATE>, {maxBytes, unusable}: JsonBodyTerms): Promise<readonly Uint8Array[]> {
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    for (let chunk = await nextChunk(reader, tooLate, unusable); chunk !== undefined; chunk = await nextChunk(reader, tooLate, unusable)) {
        bytes += chunk.byteLength;
        if (bytes > maxBytes) throw tooLarge();
        chunks.push(chunk);
    }
    return chunks;
}

async function limitedBytes(body: ReadableStream<Uint8Array>, terms: JsonBodyTerms): Promise<Uint8Array> {
    const reader = body.getReader(), {promise: tooLate, resolve} = Promise.withResolvers<typeof TOO_LATE>();
    const deadline = setTimeout(resolve, terms.deadlineMs, TOO_LATE);
    try {
        return Buffer.concat(await chunksOf(reader, tooLate, terms));
    } catch (error) {
        void reader.cancel().catch(ignoreFailure);
        throw error;
    } finally {
        clearTimeout(deadline);
    }
}

export async function jsonBodyOf(request: Request, terms: JsonBodyTerms): Promise<unknown> {
    if (request.body === null) throw terms.unusable();
    const bytes = await limitedBytes(request.body, terms);
    try {
        return receivedJsonOf(new TextDecoder(UTF8, FAIL_ON_INVALID_TEXT).decode(bytes));
    } catch {
        throw terms.unusable();
    }
}
