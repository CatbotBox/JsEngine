import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import {projectWorldSurface} from "./projectWorldFrames";
import type {ProjectWorldFrames, ProjectWorldSurface} from "./projectWorldFrames";

export interface SceneViewSizing {
    surfaceSize(own: ProjectWorldFrames): ProjectWorldSurface;

    onResize(own: ProjectWorldFrames, listener: () => void): () => void;
}

const HIDDEN_EXTENT = 0;

export function isShownSurface(surface: ProjectWorldSurface): boolean {
    return surface.kind === "cells" ? surface.columns > 0 && surface.rows > 0 : surface.widthPx > 0 && surface.heightPx > 0;
}

export const OWN_SIZE: SceneViewSizing = {
    surfaceSize: own => own.surface,
    onResize: (own, listener) => own.onResize(() => listener()),
};

export class GameSizedView implements SceneViewSizing {
    private last: ProjectWorldSurface | undefined;

    public constructor(private readonly game: ProjectWorldFrames, private readonly backend: RenderBackendKind) {
    }

    public get gameSurface(): ProjectWorldSurface | undefined {
        const surface = this.game.surface;
        if (isShownSurface(surface)) this.last = surface;
        return this.last;
    }

    public surfaceSize(own: ProjectWorldFrames): ProjectWorldSurface {
        const game = this.gameSurface;
        return game !== undefined && isShownSurface(own.surface) ? game : projectWorldSurface(this.backend, HIDDEN_EXTENT, HIDDEN_EXTENT);
    }

    public onResize(own: ProjectWorldFrames, listener: () => void): () => void {
        const stopOwn = own.onResize(() => listener());
        const stopGame = this.game.onResize(() => listener());
        return () => {
            stopOwn();
            stopGame();
        };
    }
}
