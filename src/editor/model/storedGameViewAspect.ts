import type {EditorStorage} from "./editorStorage";
import {fittedAspectRect, GAME_VIEW_ASPECT_STORAGE_KEY, gameViewAspectOf} from "./gameViewAspect";
import type {FittedRect, GameViewAspect} from "./gameViewAspect";
import type {GameViewAspectHost} from "./viewCommands";

const EVEN_DIVISOR = 2;
const NO_EXTENT = 0;

function evenlyCentred(areaExtent: number, extent: number): number {
    return Math.max(NO_EXTENT, extent - (areaExtent - extent) % EVEN_DIVISOR);
}

export function fittedAspectRectInUnits(areaWidth: number, areaHeight: number, widthToHeight: number, unitHeightPerWidth: number): FittedRect {
    return fittedAspectRect(areaWidth, areaHeight, widthToHeight * unitHeightPerWidth);
}

export function evenlyCentredInWholeUnits(areaWidth: number, areaHeight: number, rect: FittedRect): FittedRect {
    const wholeWidth = Math.floor(areaWidth), wholeHeight = Math.floor(areaHeight);
    const width = evenlyCentred(wholeWidth, Math.min(rect.width, wholeWidth)), height = evenlyCentred(wholeHeight, Math.min(rect.height, wholeHeight));
    return {left: (wholeWidth - width) / EVEN_DIVISOR, top: (wholeHeight - height) / EVEN_DIVISOR, width, height};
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
