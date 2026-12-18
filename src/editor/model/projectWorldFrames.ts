import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import type {UiWorldViewSource} from "../../engine/ui/node/uiWorldViewSource";
import {sameWorldFrame} from "./sameWorldFrame";

export type ProjectWorldSurface =
    | {readonly kind: "cells", readonly columns: number, readonly rows: number}
    | {readonly kind: "pixels", readonly widthPx: number, readonly heightPx: number};

export interface ProjectScreenUnit {
    readonly x: number;
    readonly y: number;
}

export interface ProjectWorldFrame {
    readonly frame: unknown;
    readonly screenUnit?: ProjectScreenUnit;
    readonly firstShown?: () => void;

    release(): void;
}

type SurfaceListener = (surface: ProjectWorldSurface) => void;
type NewFrameListener = () => void;

export const CELL_SCREEN_UNIT: ProjectScreenUnit = {x: 1, y: 1};

const HIDDEN_EXTENT = 0;
const NO_FRAMES = 0;

export function projectWorldSurface(backend: RenderBackendKind, width: number, height: number): ProjectWorldSurface {
    return backend === "cells" ? {kind: "cells", columns: width, rows: height} : {kind: "pixels", widthPx: width, heightPx: height};
}

function sameSurface(a: ProjectWorldSurface, b: ProjectWorldSurface): boolean {
    if (a.kind === "cells") return b.kind === "cells" && a.columns === b.columns && a.rows === b.rows;
    return b.kind === "pixels" && a.widthPx === b.widthPx && a.heightPx === b.heightPx;
}

export class ProjectWorldFrames implements UiWorldViewSource {
    private _shown: ProjectWorldFrame | undefined;
    private _frameNumber = NO_FRAMES;
    private _shownOnce = false;
    private readonly _replaced: ProjectWorldFrame[] = [];
    private _surface: ProjectWorldSurface;
    private readonly _surfaceListeners = new Set<SurfaceListener>();
    private readonly _newFrameListeners = new Set<NewFrameListener>();

    public constructor(public readonly backend: RenderBackendKind) {
        this._surface = projectWorldSurface(backend, HIDDEN_EXTENT, HIDDEN_EXTENT);
    }

    public get frame(): unknown {
        return this._shown?.frame;
    }

    public get frameNumber(): number {
        return this._frameNumber;
    }

    public get surface(): ProjectWorldSurface {
        return this._surface;
    }

    public get screenUnit(): ProjectScreenUnit | undefined {
        return this.backend === "cells" ? CELL_SCREEN_UNIT : this._shown?.screenUnit;
    }

    public show(width: number, height: number): void {
        this.resize(projectWorldSurface(this.backend, width, height));
    }

    public hide(): void {
        this.resize(projectWorldSurface(this.backend, HIDDEN_EXTENT, HIDDEN_EXTENT));
    }

    public frameShown(): void {
        for (const replaced of this._replaced.splice(0)) replaced.release();
        if (this._shownOnce || this._shown === undefined) return;
        this._shownOnce = true;
        this._shown.firstShown?.();
    }

    public receive(frame: ProjectWorldFrame): void {
        if (this._shown !== undefined && sameWorldFrame(this._shown.frame, frame.frame)) {
            frame.release();
            return;
        }
        if (this._shown !== undefined) this._replaced.push(this._shown);
        this._shown = frame;
        this._shownOnce = false;
        this._frameNumber++;
        for (const listener of [...this._newFrameListeners]) listener();
    }

    public onNewFrame(listener: NewFrameListener): () => void {
        const entry: NewFrameListener = () => listener();
        this._newFrameListeners.add(entry);
        return () => {
            this._newFrameListeners.delete(entry);
        };
    }

    public onResize(listener: SurfaceListener): () => void {
        const entry: SurfaceListener = surface => listener(surface);
        this._surfaceListeners.add(entry);
        return () => {
            this._surfaceListeners.delete(entry);
        };
    }

    public clear(): void {
        for (const replaced of this._replaced.splice(0)) replaced.release();
        this._shown?.release();
        this._shown = undefined;
    }

    private resize(surface: ProjectWorldSurface): void {
        if (sameSurface(surface, this._surface)) return;
        this._surface = surface;
        for (const listener of [...this._surfaceListeners]) listener(surface);
    }
}
