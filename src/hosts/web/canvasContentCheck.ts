import type {FrameVisibleCheck} from "./firstFrameSignal";

export const SAMPLE_WIDTH_PX = 160;
export const SAMPLE_HEIGHT_PX = 90;

const RGBA_CHANNELS = 4;
const COLOR_CHANNELS = 3;
const VISIBLE_CHANNEL_DIFFERENCE = 8;
const READ_BACK: CanvasRenderingContext2DSettings = {willReadFrequently: true};

export function showsMoreThanOneColor(rgba: ArrayLike<number>): boolean {
    for (let pixel = RGBA_CHANNELS; pixel < rgba.length; pixel += RGBA_CHANNELS) {
        for (let channel = 0; channel < COLOR_CHANNELS; channel++) {
            if (Math.abs(rgba[pixel + channel] - rgba[channel]) >= VISIBLE_CHANNEL_DIFFERENCE) return true;
        }
    }
    return false;
}

export function canvasContentCheck(canvas: HTMLCanvasElement): FrameVisibleCheck {
    const sample = canvas.ownerDocument.createElement("canvas");
    sample.width = SAMPLE_WIDTH_PX;
    sample.height = SAMPLE_HEIGHT_PX;
    const context = sample.getContext("2d", READ_BACK);
    return () => {
        if (context === null || canvas.width === 0 || canvas.height === 0) return false;
        context.drawImage(canvas, 0, 0, SAMPLE_WIDTH_PX, SAMPLE_HEIGHT_PX);
        return showsMoreThanOneColor(context.getImageData(0, 0, SAMPLE_WIDTH_PX, SAMPLE_HEIGHT_PX).data);
    };
}
