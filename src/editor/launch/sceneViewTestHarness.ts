import type {GpuCanvasPresenterFactory} from "../../backends/gpu/gpuCanvasPixelPresenter";
import type {GpuCanvasSurface} from "../../backends/gpu/gpuTypes";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import type {EditorWorldService} from "../world/editorWorldService";
import type {SceneViewHost, SceneViewScope, SceneViewTransferable} from "./sceneViewChannel";
import type {SceneViewWorkerMessage} from "./sceneViewProtocol";

type MessageListener = (event: {readonly data: unknown}) => void;
type BrowserGlobals = {OffscreenCanvas?: unknown, ImageBitmap?: unknown};

export class FakeImageBitmap {
    public constructor(public readonly width: number, public readonly height: number) {
    }

    public close(): void {
    }
}

export class FakeOffscreenCanvas implements GpuCanvasSurface {
    public readonly bitmaps: FakeImageBitmap[] = [];

    public constructor(public width: number, public height: number) {
    }

    public transferToImageBitmap(): FakeImageBitmap {
        const bitmap = new FakeImageBitmap(this.width, this.height);
        this.bitmaps.push(bitmap);
        return bitmap;
    }
}

export async function withOffscreenCanvas(body: () => void | Promise<void>): Promise<void> {
    const scope = globalThis as BrowserGlobals;
    const previous: BrowserGlobals = {OffscreenCanvas: scope.OffscreenCanvas, ImageBitmap: scope.ImageBitmap};
    scope.OffscreenCanvas = FakeOffscreenCanvas;
    scope.ImageBitmap = FakeImageBitmap;
    try {
        await body();
    } finally {
        for (const name of ["OffscreenCanvas", "ImageBitmap"] as const) {
            if (previous[name] === undefined) delete scope[name];
            else scope[name] = previous[name];
        }
    }
}

export class FakeWorkerScope implements SceneViewScope {
    public readonly posted: {message: SceneViewWorkerMessage, transfer: SceneViewTransferable[] | undefined}[] = [];
    private readonly listeners: MessageListener[] = [];

    public postMessage(message: SceneViewWorkerMessage, transfer?: SceneViewTransferable[]): void {
        this.posted.push({message, transfer});
    }

    public addEventListener(_type: "message", listener: MessageListener): void {
        this.listeners.push(listener);
    }

    public send(data: unknown): void {
        for (const listener of this.listeners) listener({data});
    }

    public sent<Kind extends SceneViewWorkerMessage["kind"]>(kind: Kind): Extract<SceneViewWorkerMessage, {kind: Kind}>[] {
        return this.posted.map(({message}) => message).filter((message): message is Extract<SceneViewWorkerMessage, {kind: Kind}> => message.kind === kind);
    }

    public kinds(): string[] {
        return this.posted.map(({message}) => message.kind);
    }
}

export function framedViewHost(service: EditorWorldService, backend: RenderBackendKind, canvasPresenter?: GpuCanvasPresenterFactory): SceneViewHost {
    return {
        backend,
        canvasPresenter,
        open: (view, presenter) => service.showFramedView(view, presenter),
        close: view => service.closeFramedView(view),
        frameInfo: view => service.framedViewInfo(view),
    };
}
