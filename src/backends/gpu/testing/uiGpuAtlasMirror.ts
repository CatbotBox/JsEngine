import type {UiGlyphAtlas, UiGlyphUpload} from "../ui/uiGlyphAtlas";
import type {UiGpuAtlasTexels} from "./uiGpuReferenceRaster";

const NO_SIDE_PX = 0;
const NONE = 0;

export class UiGpuAtlasMirror implements UiGpuAtlasTexels {
    public uploads = NONE;
    public uploadedBytes = NONE;
    private _sidePx = NO_SIDE_PX;
    private _texels = new Uint8Array(NONE);

    public get sidePx(): number {
        return this._sidePx;
    }

    public get texels(): Uint8Array {
        return this._texels;
    }

    public mirror(atlas: UiGlyphAtlas): this {
        if (atlas.sidePx !== this._sidePx) {
            this._sidePx = atlas.sidePx;
            this._texels = new Uint8Array(atlas.sidePx * atlas.sidePx);
            atlas.reuploadAll();
        }
        for (const upload of atlas.takeUploads()) this.write(upload);
        return this;
    }

    private write(upload: UiGlyphUpload): void {
        for (let row = 0; row < upload.heightPx; row++) {
            const from = row * upload.widthPx;
            this._texels.set(upload.bytes.subarray(from, from + upload.widthPx), (upload.topPx + row) * this._sidePx + upload.leftPx);
        }
        this.uploads++;
        this.uploadedBytes += upload.bytes.length;
    }
}
