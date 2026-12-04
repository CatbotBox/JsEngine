import type {EditorStorage} from "./editorStorage";
import {fittedAspectRect, GAME_VIEW_ASPECT_STORAGE_KEY, gameViewAspectOf} from "./gameViewAspect";
import type {FittedRect, GameViewAspect} from "./gameViewAspect";
import type {GameViewAspectHost} from "./viewCommands";

export function fittedAspectRectInUnits(areaWidth: number, areaHeight: number, widthToHeight: number, unitHeightPerWidth: number): FittedRect {
    return fittedAspectRect(areaWidth, areaHeight, widthToHeight * unitHeightPerWidth);
}

export class StoredGameViewAspect implements GameViewAspectHost {
    private _chosen: GameViewAspect | undefined;
    private _readFrom: EditorStorage | undefined;

    public constructor(private readonly _storage: () => EditorStorage) {
    }

    public get chosen(): GameViewAspect {
        const storage = this._storage();
        if (this._chosen === undefined || this._readFrom !== storage) {
            this._readFrom = storage;
            this._chosen = gameViewAspectOf(storage.read(GAME_VIEW_ASPECT_STORAGE_KEY));
        }
        return this._chosen;
    }

    public gameViewAspect(): string {
        return this.chosen.id;
    }

    public setGameViewAspect(id: string): void {
        const storage = this._storage();
        this._chosen = gameViewAspectOf(id);
        this._readFrom = storage;
        storage.write(GAME_VIEW_ASPECT_STORAGE_KEY, this._chosen.id);
    }
}
