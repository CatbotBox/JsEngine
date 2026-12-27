import {Resource} from "../../../engine/core";
import {SpriteCellRasterizerConfig} from "./spriteCellRasterizer";
import {Color} from "../../../engine/rendering/color";
import {SIX_BITS_PER_CHANNEL_MASK} from "../../../engine/rendering/packedRgb";


export class SpriteCellPassSettings extends Resource {
    public maxDepthFade: number = Number.POSITIVE_INFINITY;
    public colorQuantMask: number = SIX_BITS_PER_CHANNEL_MASK;
    public backgroundColor: Color = Color.BLACK;
    public halfBlockCells: boolean = true;

    public toRasterizerConfig(): SpriteCellRasterizerConfig {
        return {
            maxDepthFade: this.maxDepthFade,
            colorQuantMask: this.colorQuantMask,
            backgroundColor: this.backgroundColor,
            halfBlock: this.halfBlockCells,
        };
    }
}
