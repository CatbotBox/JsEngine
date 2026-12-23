import type {FetchedFile, FetchFile, FetchFileOptions} from "../fetchedByteStreams";
import {PreloadedFileSource} from "../preloadedFileSource";

const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;

export type ServedFiles = Record<string, string | Uint8Array>;

function chunked(bytes: Uint8Array, chunkBytes: number): ReadableStream<Uint8Array> {
    return new ReadableStream({
        start(controller) {
            for (let offset = 0; offset < bytes.length; offset += chunkBytes) controller.enqueue(bytes.slice(offset, offset + chunkBytes));
            controller.close();
        },
    });
}

export class FakeSite {
    public readonly requested: string[] = [];
    public readonly caches: FetchFileOptions["cache"][] = [];
    public readonly failures = new Map<string, number>();
    private readonly gates = new Map<string, Promise<void>>();

    public constructor(public readonly served: ServedFiles = {}, private readonly streamedChunkBytesOrWhole?: number) {
    }

    public readonly fetch: FetchFile = async (url, options): Promise<FetchedFile> => {
        this.requested.push(url);
        this.caches.push(options?.cache);
        await this.gates.get(url);
        const body = this.served[url], status = this.failures.get(url) ?? (body === undefined ? HTTP_NOT_FOUND : HTTP_OK);
        if (status !== HTTP_OK) return new Response("", {status});
        const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body;
        if (this.streamedChunkBytesOrWhole !== undefined) return new Response(chunked(bytes, this.streamedChunkBytesOrWhole));
        return {ok: true, status, arrayBuffer: async () => bytes.slice().buffer};
    };

    public hold(url: string): () => void {
        let release = (): void => undefined;
        this.gates.set(url, new Promise(open => release = open));
        return release;
    }

    public fileSource(): PreloadedFileSource {
        return new PreloadedFileSource({fetch: this.fetch});
    }
}
