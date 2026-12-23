import {HttpError} from "./httpError";

export interface RequestBodyLimits {
    readonly maxBytes: number;
    readonly timeLimitMs?: number;
}

export const HTTP_REQUEST_TIMEOUT = 408;
export const HTTP_PAYLOAD_TOO_LARGE = 413;

const MS_PER_SECOND = 1000;
const NO_BYTES = new Uint8Array(0);

async function readWithin(body: ReadableStream<Uint8Array>, maxBytes: number): Promise<Uint8Array> {
    const reader = body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    for (;;) {
        const {done, value} = await reader.read();
        if (done) return new Uint8Array(Buffer.concat(chunks));
        totalBytes += value.length;
        if (totalBytes > maxBytes) throw new HttpError(HTTP_PAYLOAD_TOO_LARGE, `this request's body may hold at most ${maxBytes} bytes`);
        chunks.push(value);
    }
}

export async function requestTextWithin(request: Request, limits: RequestBodyLimits): Promise<string> {
    return new TextDecoder().decode(await requestBytesWithin(request, limits));
}

export async function requestBytesWithin(request: Request, limits: RequestBodyLimits): Promise<Uint8Array> {
    if (request.body === null) return NO_BYTES;
    const read = readWithin(request.body, limits.maxBytes);
    const {timeLimitMs} = limits;
    if (timeLimitMs === undefined) return await read;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new HttpError(HTTP_REQUEST_TIMEOUT, `this request's body must arrive within ${timeLimitMs / MS_PER_SECOND} s`)), timeLimitMs);
    });
    try {
        return await Promise.race([read, late]);
    } finally {
        clearTimeout(timer);
    }
}
