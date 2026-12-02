import {desktopSaveDataUrl, isDesktopSaveDataListing} from "../../engine/saveData";
import type {SaveDataStore, SaveDataTexts} from "../../engine/saveData";

export interface SaveDataResponse {
    readonly ok: boolean;
    readonly status: number;
    text(): Promise<string>;
}

export interface SaveDataRequestInit {
    readonly method: string;
    readonly body?: string;
}

export type SaveDataFetch = (url: string, init?: SaveDataRequestInit) => Promise<SaveDataResponse>;

const PUT = "PUT";
const DELETE = "DELETE";

async function requireOk(response: SaveDataResponse, action: string): Promise<SaveDataResponse> {
    if (response.ok) return response;
    throw new Error(`the desktop app answered ${response.status} to ${action}: ${await response.text()}`);
}

export class DesktopSaveDataStore implements SaveDataStore {
    private _directory: string | undefined;

    public constructor(private readonly _fetch: SaveDataFetch, private readonly _gameFolder: string) {
    }

    public get location(): string {
        return this._directory ?? `the desktop app's save folder "${this._gameFolder}"`;
    }

    public async readAll(): Promise<SaveDataTexts> {
        const response = await requireOk(await this._fetch(desktopSaveDataUrl(this._gameFolder)), "reading the save folder");
        const listing: unknown = JSON.parse(await response.text());
        if (!isDesktopSaveDataListing(listing)) throw new Error("the desktop app sent a save folder listing this page cannot read");
        this._directory = listing.directory;
        return new Map(Object.entries(listing.documents));
    }

    public async write(key: string, text: string): Promise<void> {
        await requireOk(await this._fetch(desktopSaveDataUrl(this._gameFolder, key), {method: PUT, body: text}), `writing "${key}"`);
    }

    public async remove(key: string): Promise<void> {
        await requireOk(await this._fetch(desktopSaveDataUrl(this._gameFolder, key), {method: DELETE}), `removing "${key}"`);
    }
}
