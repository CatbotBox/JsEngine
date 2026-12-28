import {JSON_CONTENT_TYPE, MAX_SCORE_BODY_BYTES} from "../../engine/leaderboards";
import {OnlineRefusal, OnlineStatus} from "./onlineAnswers";

const CONTENT_TYPE_HEADER = "content-type";
const CONTENT_LENGTH_HEADER = "content-length";
const PARAMETER_SEPARATOR = ";";
const UTF8 = "utf-8";
const FAIL_ON_INVALID_TEXT = {fatal: true} as const;
const TOO_LATE = "tooLate";

type BodyReader = ReadableStreamDefaultReader<Uint8Array>;

function ignoreFailure(): void {
}

function tooLarge(): OnlineRefusal {
    return new OnlineRefusal(OnlineStatus.ContentTooLarge, "This is too large for a score.");
}

export function unusableScore(): OnlineRefusal {
    return new OnlineRefusal(OnlineStatus.BadRequest, "This is not a score that this leaderboard takes.");
}

export function requireScoreHeaders(headers: Headers): void {
    const [contentType] = (headers.get(CONTENT_TYPE_HEADER) ?? "").split(PARAMETER_SEPARATOR, 1);
    if (contentType.trim().toLowerCase() !== JSON_CONTENT_TYPE) throw new OnlineRefusal(OnlineStatus.UnsupportedMediaType, `A score is sent as ${JSON_CONTENT_TYPE}.`);
    if (Number(headers.get(CONTENT_LENGTH_HEADER) ?? 0) > MAX_SCORE_BODY_BYTES) throw tooLarge();
}

async function nextChunk(reader: BodyReader, tooLate: Promise<typeof TOO_LATE>): Promise<Uint8Array | undefined> {
    const read = await Promise.race([reader.read().catch(() => {
        throw unusableScore();
    }), tooLate]);
    if (read === TOO_LATE) throw new OnlineRefusal(OnlineStatus.RequestTimeout, "The score took too long to arrive.");
    return read.done ? undefined : read.value;
}

async function chunksOf(reader: BodyReader, tooLate: Promise<typeof TOO_LATE>): Promise<readonly Uint8Array[]> {
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    for (let chunk = await nextChunk(reader, tooLate); chunk !== undefined; chunk = await nextChunk(reader, tooLate)) {
        bytes += chunk.byteLength;
        if (bytes > MAX_SCORE_BODY_BYTES) throw tooLarge();
        chunks.push(chunk);
    }
    return chunks;
}

async function limitedBytes(body: ReadableStream<Uint8Array>, deadlineMs: number): Promise<Uint8Array> {
    const reader = body.getReader(), {promise: tooLate, resolve} = Promise.withResolvers<typeof TOO_LATE>();
    const deadline = setTimeout(resolve, deadlineMs, TOO_LATE);
    try {
        return Buffer.concat(await chunksOf(reader, tooLate));
    } catch (error) {
        void reader.cancel().catch(ignoreFailure);
        throw error;
    } finally {
        clearTimeout(deadline);
    }
}

export async function scoreJsonOf(request: Request, deadlineMs: number): Promise<unknown> {
    if (request.body === null) throw unusableScore();
    const bytes = await limitedBytes(request.body, deadlineMs);
    try {
        return JSON.parse(new TextDecoder(UTF8, FAIL_ON_INVALID_TEXT).decode(bytes)) as unknown;
    } catch {
        throw unusableScore();
    }
}
