import type {HostedWorldFrames, HostedWorldScreenUnit} from "./hostedWorldFrames";

export interface HostedPicture {
    readonly width: number;
    readonly height: number;
    readonly rgba: Uint8ClampedArray;
}

export interface HostedPictureFrame {
    readonly bitmap: HostedPicture;
    readonly widthPx: number;
    readonly heightPx: number;
}

export type HostedPictureRelease = () => void;

export class HostedPictureFrames {
    private _newest: HostedPictureFrame | undefined;

    public constructor(private readonly frames: HostedWorldFrames, private readonly onReleased: HostedPictureRelease) {
    }

    public shows(picture: HostedPicture | undefined): boolean {
        const {_newest: newest, frames: {size: {width, height}}} = this;
        return newest !== undefined && newest.bitmap === picture && newest.widthPx === width && newest.heightPx === height;
    }

    public show(bitmap: HostedPicture, screenUnit: HostedWorldScreenUnit): void {
        const {width: widthPx, height: heightPx} = this.frames.size, frame: HostedPictureFrame = {bitmap, widthPx, heightPx};
        this._newest = frame;
        this.frames.receive({frame, screenUnit, release: () => this.release(frame)});
    }

    private release(frame: HostedPictureFrame): void {
        if (frame !== this._newest) return;
        this._newest = undefined;
        this.onReleased();
    }
}
