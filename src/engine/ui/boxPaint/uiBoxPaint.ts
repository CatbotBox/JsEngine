import {Component, Resource} from "../../core";
import type {ComponentCtor} from "../../core";
import {TextColor} from "../../rendering/textColor";

export type UiHairlineEdges = "none" | "all" | "top" | "bottom" | "left" | "right";

export const UI_HAIRLINE_EDGES: Readonly<Record<UiHairlineEdges, UiHairlineEdges>> = {none: "none", all: "all", top: "top", bottom: "bottom", left: "left", right: "right"};

export const DEFAULT_HAIRLINE_PX = 1;
export const OPAQUE_FILL = 1;

export class UiBoxPaint extends Component {
    public hairlineEdges: UiHairlineEdges = UI_HAIRLINE_EDGES.none;
    public hairlinePx = DEFAULT_HAIRLINE_PX;
    public hairlineColor: TextColor = TextColor.DEFAULT;
    public focusedHairlineColor: TextColor = TextColor.DEFAULT;
    public fillColor: TextColor = TextColor.DEFAULT;
    public fillOpacity = OPAQUE_FILL;
}

export interface UiBoxPaintRule {
    readonly type: ComponentCtor<Component>;
    readonly paint: Readonly<UiBoxPaint>;
}

export class UiBoxPaintRules extends Resource {
    public rules: readonly UiBoxPaintRule[] = [];
}

export function boxPaintOf(fields: Partial<UiBoxPaint>): UiBoxPaint {
    return Object.assign(new UiBoxPaint(), fields);
}
