import {UiNodeComponent} from "./uiNodeComponent";
import {Color} from "../../rendering/color";
import type {SpriteImage} from "../../rendering/2d/spriteImage";
import type {FlexImageContent} from "../layout/flexStyle";

export type UiImageFit = "natural" | "stretch";

export const UI_IMAGE_FITS: Readonly<Record<UiImageFit, UiImageFit>> = {natural: "natural", stretch: "stretch"};

export class UiImage extends UiNodeComponent implements FlexImageContent {
    public image: SpriteImage | undefined = undefined;
    public opacity = 1;
    public fit: UiImageFit = "natural";
    private _tint = Color.WHITE;

    public get tint(): Color {
        return this._tint;
    }

    public set tint(value: Color) {
        this._tint = Color.packedRgb(value);
    }
}
