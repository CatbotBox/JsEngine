import type {FetchedFile, FetchFile} from "../fetchedByteStreams";
import {PreloadedFileSource} from "../preloadedFileSource";

const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;

export type ServedFiles = Record<string, string | Uint8Array>;

export function fetched(status: number, body: string | Uint8Array = ""): FetchedFile {
    const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body;
    return {ok: status === HTTP_OK, status, arrayBuffer: async () => bytes.slice().buffer};
}

export class FakeSite {
    public readonly requested: string[] = [];
    private readonly gates = new Map<string, Promise<void>>();

    public constructor(public readonly served: ServedFiles = {}) {
    }

    public readonly fetch: FetchFile = async url => {
        this.requested.push(url);
        await this.gates.get(url);
        const body = this.served[url];
        return body === undefined ? fetched(HTTP_NOT_FOUND) : fetched(HTTP_OK, body);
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
