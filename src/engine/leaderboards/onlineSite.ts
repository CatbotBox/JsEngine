import type {PlatformSite} from "../platform/platform";
import type {LeaderboardKey} from "./leaderboardSettings";
import {JSON_CONTENT_TYPE, leaderboardPath, onlineOfferPath, PLAYER_NAME_PARAMETER} from "./onlineProtocol";
import type {ScoreSubmission} from "./onlineProtocol";

export const SITE_REQUEST_TIMEOUT_MS = 5000;

const GAME_FOLDER = /^(.*\/)([^/]+)\/$/;
const NO_NAME = "";
const NO_QUERY = "";
const NOT_CACHED: RequestInit = {cache: "no-store"};
const OUTLIVES_PAGE = true;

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

export class OnlineSite {
    private constructor(private readonly site: PlatformSite, private readonly rootUrl: string, private readonly game: string, private readonly timeoutMs: number) {
    }

    public static of(site: PlatformSite | undefined, timeoutMs: number): OnlineSite | undefined {
        if (site === undefined) return undefined;
        const {origin, pathname} = new URL(site.folderUrl), folders = GAME_FOLDER.exec(pathname);
        if (folders === null) return undefined;
        const [, rootPath, game] = folders;
        return new OnlineSite(site, origin + rootPath, game, timeoutMs);
    }

    public askOffer(): Promise<SiteAnswer | undefined> {
        return this.answerInTime(onlineOfferPath(this.game));
    }

    public askPage(key: LeaderboardKey, playerName: string): Promise<SiteAnswer | undefined> {
        const query = playerName === NO_NAME ? NO_QUERY : `?${new URLSearchParams({[PLAYER_NAME_PARAMETER]: playerName})}`;
        return this.answerInTime(leaderboardPath(this.game, key) + query);
    }

    public sendScore(key: LeaderboardKey, {name, score, details}: ScoreSubmission): Promise<SiteAnswer | undefined> {
        return this.answerInTime(leaderboardPath(this.game, key), {
            method: "POST",
            headers: {"Content-Type": JSON_CONTENT_TYPE},
            body: JSON.stringify({name, score, details}),
            keepalive: OUTLIVES_PAGE,
        });
    }

    private async answerInTime(path: string, init: RequestInit = {}): Promise<SiteAnswer | undefined> {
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
