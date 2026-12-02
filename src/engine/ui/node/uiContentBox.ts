import {DEFAULT_FLEX_CONTAINER} from "../layout/flexLayout";
import {borderInsetOf} from "../layout/flexStyle";
import type {FlexBoxStyle, FlexContainerStyle} from "../layout/flexStyle";

const INSET_SIDES_PER_AXIS = 2;

export class UiContentBox {
    public left = 0;
    public top = 0;
    public width = 0;
    public height = 0;

    public measure(x: number, y: number, width: number, height: number, container: FlexContainerStyle | undefined, box: FlexBoxStyle | undefined): this {
        const padding = container ?? DEFAULT_FLEX_CONTAINER;
        const inset = borderInsetOf(box);
        this.left = x + padding.paddingLeft + inset;
        this.top = y + padding.paddingTop + inset;
        this.width = Math.max(0, width - padding.paddingLeft - padding.paddingRight - INSET_SIDES_PER_AXIS * inset);
        this.height = Math.max(0, height - padding.paddingTop - padding.paddingBottom - INSET_SIDES_PER_AXIS * inset);
        return this;
    }
}
