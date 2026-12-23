const FIRST_CANVAS_PX = 1;

export type OffscreenCanvasFactory = () => OffscreenCanvas;

export function newOffscreenCanvas(): OffscreenCanvas {
    return new OffscreenCanvas(FIRST_CANVAS_PX, FIRST_CANVAS_PX);
}

export function readableContextOf(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
    const context = canvas.getContext("2d", {willReadFrequently: true});
    if (context === null) throw new Error("an OffscreenCanvas gave no 2d context to draw the hosted world on");
    return context;
}
