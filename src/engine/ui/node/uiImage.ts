import {UiNodeComponent} from "./uiNodeComponent";
import {PACKED_RGB_MASK, WHITE_RGB} from "../../rendering/packedRgb";
import type {SpriteImage} from "../../rendering/2d/spriteImage";
import type {FlexImageContent} from "../layout/flexStyle";

export class UiImage extends UiNodeComponent implements FlexImageContent {
    public image: SpriteImage | undefined = undefined;
    public opacity = 1;
    private _tint = WHITE_RGB;

    public get tint(): number {
        return this._tint;
    }

    public set tint(value: number) {
        this._tint = value & PACKED_RGB_MASK;
    }
}
