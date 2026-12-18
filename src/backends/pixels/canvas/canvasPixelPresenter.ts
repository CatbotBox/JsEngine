import {RGBA_BYTES_PER_PIXEL} from "../pixelFrame";
import type {PixelFrame, PixelFrameArea} from "../pixelFrame";
import type {PixelPresenter, PixelPresenterSize} from "../pixelPresenter";
import {UnshownPixelChanges} from "./unshownPixelChanges";

const IMAGE_ORIGIN_PX = 0;

export interface PixelImageData {
    readonly width: number;
    readonly height: number;
    readonly data: Uint8ClampedArray;
}

export interface CanvasPixelContext<Image extends PixelImageData> {
    createImageData(width: number, height: number): Image;
    putImageData(image: Image, x: number, y: number, dirtyX?: number, dirtyY?: number, dirtyWidth?: number, dirtyHeight?: number): void;
}

export interface CanvasPixelSurface {
    width: number;
    height: number;
}

export interface CanvasPixelPresenterOptions<Image extends PixelImageData> {
    readonly canvas: CanvasPixelSurface;
    readonly context: CanvasPixelContext<Image>;
}

export class CanvasPixelPresenter<Image extends PixelImageData> implements PixelPresenter {
    private readonly canvas: CanvasPixelSurface;
    private readonly context: CanvasPixelContext<Image>;
    private readonly resizeListeners = new Set<() => void>();
    private image: Image | undefined;
    private readonly unshown = new UnshownPixelChanges();

    public constructor(options: CanvasPixelPresenterOptions<Image>) {
        this.canvas = options.canvas;
        this.context = options.context;
    }

    public size(): PixelPresenterSize {
        return {widthPx: this.canvas.width, heightPx: this.canvas.height};
    }

    public onResize(listener: () => void): () => void {
        const entry = () => listener();
        this.resizeListeners.add(entry);
        return () => {
            this.resizeListeners.delete(entry);
        };
    }

    public resize(widthPx: number, heightPx: number): void {
        if (widthPx === this.canvas.width && heightPx === this.canvas.height) return;
        this.canvas.width = widthPx;
        this.canvas.height = heightPx;
        this.unshown.showAll();
        for (const listener of [...this.resizeListeners]) listener();
    }

    public start(): void {
    }

    public stop(): void {
    }

    public present(frame: PixelFrame): void {
        if (frame.widthPx === 0 || frame.heightPx === 0) return;
        const cached = this.image;
        const area = this.unshown.areaToShow(frame);
        const image = this.imageFor(frame.widthPx, frame.heightPx);
        if (area === undefined || image !== cached) {
            image.data.set(frame.rgba);
            this.context.putImageData(image, IMAGE_ORIGIN_PX, IMAGE_ORIGIN_PX);
            return;
        }
        if (area.left >= area.right || area.top >= area.bottom) return;
        this.copyArea(image, frame, area);
        this.context.putImageData(image, IMAGE_ORIGIN_PX, IMAGE_ORIGIN_PX, area.left, area.top, area.right - area.left, area.bottom - area.top);
    }

    public skip(frame: PixelFrame): void {
        this.unshown.missed(frame);
    }

    private copyArea(image: Image, frame: PixelFrame, area: PixelFrameArea): void {
        const rowBytes = frame.widthPx * RGBA_BYTES_PER_PIXEL, leftByte = area.left * RGBA_BYTES_PER_PIXEL, rightByte = area.right * RGBA_BYTES_PER_PIXEL;
        for (let y = area.top; y < area.bottom; y++) {
            const rowStart = y * rowBytes;
            image.data.set(frame.rgba.subarray(rowStart + leftByte, rowStart + rightByte), rowStart + leftByte);
        }
    }

    private imageFor(widthPx: number, heightPx: number): Image {
        const cached = this.image;
        if (cached !== undefined && cached.width === widthPx && cached.height === heightPx) return cached;
        const created = this.context.createImageData(widthPx, heightPx);
        this.image = created;
        return created;
    }
}
