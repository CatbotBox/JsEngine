import {projectApiFailureOf} from "./projectServerApi";
import type {ProjectApiFailure} from "./projectServerApi";

export interface HttpRequestInit {
    readonly method?: string;
    readonly body?: string | Uint8Array;
    readonly headers?: Readonly<Record<string, string>>;
    readonly cache?: RequestCache;
    readonly signal?: AbortSignal;
}

export interface HttpResponseLike {
    readonly ok: boolean;
    readonly status: number;
    text(): Promise<string>;
    arrayBuffer(): Promise<ArrayBuffer>;
}

export type HttpFetch = (url: string, init?: HttpRequestInit) => Promise<HttpResponseLike>;

export async function responseFailure(response: HttpResponseLike): Promise<ProjectApiFailure> {
    return projectApiFailureOf(await response.text().catch(() => ""), response.status);
}
