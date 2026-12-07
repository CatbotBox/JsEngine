import {BitmapCanvasDisplay} from "../../hosts/web/bitmapCanvasDisplay";
import {CellCanvasDisplay} from "../../hosts/web/cellCanvasDisplay";
import {pixelCanvasDisplayOptionsFromQuery} from "../../hosts/web/framebufferFit";
import type {FixedFramebufferSize, FixedTerminalSize} from "../../hosts/web/pageQueryParameters";
import {PixelCanvasDisplay} from "../../hosts/web/pixelCanvasDisplay";
import type {SurfaceSize} from "../../hosts/web/worldWorkerProtocol";
import type {GameTarget} from "../project/editorSettings";
import {BitmapEditorViewport, CellEditorViewport, PixelEditorViewport} from "./editorViewport";
import type {SceneViewport} from "./editorViewport";

export interface GameSurfaceSource {
    surfaceSize(): SurfaceSize;

    onResize(listener: () => void): () => void;
}

export interface UiViewport extends SceneViewport {
    followGame(source: GameSurfaceSource): void;
}

const RESIZE_EVENT = "resize";

function stopNothing(): void {
}

function isShownSurface(surface: SurfaceSize): boolean {
    return surface.kind === "cells" ? surface.columns > 0 && surface.rows > 0 : surface.widthPx > 0 && surface.heightPx > 0;
}

export class FollowedGameSurface {
    private source: GameSurfaceSource | undefined;
    private last: SurfaceSize | undefined;
    private stopWatching: () => void = stopNothing;

    public constructor(private readonly container: HTMLElement) {
    }

    public follow(source: GameSurfaceSource): void {
        this.stopWatching();
        this.source = source;
        this.stopWatching = source.onResize(() => this.refit());
        this.refit();
    }

    public current(): SurfaceSize | undefined {
        const surface = this.source?.surfaceSize();
        if (surface !== undefined && isShownSurface(surface)) this.last = surface;
        return this.last;
    }

    public cells(): FixedTerminalSize {
        const followed = this;
        return {
            get columns(): number | undefined {
                const surface = followed.current();
                return surface?.kind === "cells" ? surface.columns : undefined;
            },
            get rows(): number | undefined {
                const surface = followed.current();
                return surface?.kind === "cells" ? surface.rows : undefined;
            },
        };
    }

    public pixels(): FixedFramebufferSize {
        const followed = this;
        return {
            get widthPx(): number | undefined {
                const surface = followed.current();
                return surface?.kind === "pixels" ? surface.widthPx : undefined;
            },
            get heightPx(): number | undefined {
                const surface = followed.current();
                return surface?.kind === "pixels" ? surface.heightPx : undefined;
            },
        };
    }

    public dispose(): void {
        this.stopWatching();
        this.stopWatching = stopNothing;
        this.source = undefined;
    }

    private refit(): void {
        const window = this.container.ownerDocument.defaultView;
        if (window !== null) this.container.dispatchEvent(new window.Event(RESIZE_EVENT));
    }
}

function followingViewport(viewport: SceneViewport, followed: FollowedGameSurface): UiViewport {
    return {
        gameTarget: viewport.gameTarget,
        sessionDisplay: (visible, events) => viewport.sessionDisplay(visible, events),
        sessionInput: ports => viewport.sessionInput(ports),
        cellArea: () => viewport.cellArea(),
        showError: text => viewport.showError(text),
        setShown: shown => viewport.setShown(shown),
        followGame: source => followed.follow(source),
        dispose: () => {
            followed.dispose();
            viewport.dispose();
        },
    };
}

export function uiViewportFor(gameTarget: GameTarget, container: HTMLElement, search: string, visible: boolean, pixelScale?: number): UiViewport {
    const followed = new FollowedGameSurface(container);
    const pixelOptions = {...pixelCanvasDisplayOptionsFromQuery(search, pixelScale), fixed: followed.pixels()};
    switch (gameTarget.backend) {
        case "cells":
            return followingViewport(new CellEditorViewport(new CellCanvasDisplay(container, followed.cells(), visible), gameTarget), followed);
        case "pixels":
            return followingViewport(new PixelEditorViewport(new PixelCanvasDisplay(container, pixelOptions, visible), gameTarget), followed);
        case "gpu":
            return followingViewport(new BitmapEditorViewport(new BitmapCanvasDisplay(container, pixelOptions, visible), gameTarget), followed);
    }
}
