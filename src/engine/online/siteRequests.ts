import type {PlatformSite} from "../platform/platform";
import {JSON_CONTENT_TYPE} from "./onlineAddress";

const GAME_FOLDER = /^(.*\/)([^/]+)\/$/;
const WEB_SCHEME = /^http/;
const SOCKET_SCHEME = "ws";
const NOT_CACHED: RequestInit = {cache: "no-store"};

export interface SiteAnswer {
    readonly ok: boolean;
    readonly status: number;
    readonly data: unknown;
}

function parsedJson(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

export class SiteRequests {
    private constructor(private readonly site: PlatformSite, private readonly rootUrl: string, public readonly game: string, private readonly timeoutMs: number) {
    }

    public static of(site: PlatformSite | undefined, timeoutMs: number): SiteRequests | undefined {
        if (site === undefined) return undefined;
        const {origin, pathname} = new URL(site.folderUrl), folders = GAME_FOLDER.exec(pathname);
        if (folders === null) return undefined;
        const [, rootPath, game] = folders;
        return new SiteRequests(site, origin + rootPath, game, timeoutMs);
    }

    public socketUrl(path: string): string {
        return this.rootUrl.replace(WEB_SCHEME, SOCKET_SCHEME) + path;
    }

    public post(path: string, data: object, init: RequestInit = {}): Promise<SiteAnswer | undefined> {
        return this.ask(path, {...init, method: "POST", headers: {"Content-Type": JSON_CONTENT_TYPE}, body: JSON.stringify(data)});
    }

    public async ask(path: string, init: RequestInit = {}): Promise<SiteAnswer | undefined> {
        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<undefined>(resolve => {
            timer = setTimeout(() => {
                resolve(undefined);
                controller.abort();
            }, this.timeoutMs);
        });
        try {
            return await Promise.race([this.answerTo(path, {...NOT_CACHED, ...init, signal: controller.signal}), timeout]);
        } finally {
            clearTimeout(timer);
        }
    }

    private async answerTo(path: string, init: RequestInit): Promise<SiteAnswer | undefined> {
        try {
            const response = await this.site.request(this.rootUrl + path, init);
            return {ok: response.ok, status: response.status, data: parsedJson(await response.text())};
        } catch {
            return undefined;
        }
    }
}
