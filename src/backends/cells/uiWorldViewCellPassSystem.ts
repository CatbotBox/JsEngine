import type {System, SystemCtor} from "../../engine/core";
import type {RenderPassKind} from "../../engine/rendering/renderPasses";
import {UiWorldViewPassSystem} from "../../engine/ui/node/uiWorldViewPassSystem";
import {CellRenderSystemGroup} from "./cellRenderSystemGroup";
import {UiCellPassSystem} from "./uiCellPassSystem";
import {UiWorldViewCellPainter} from "./uiWorldViewCellPainter";

export class UiWorldViewCellPassSystem extends UiWorldViewPassSystem {
    public static readonly renderPass: RenderPassKind = "worldViews";

    public constructor() {
        super((view, drawer) => new UiWorldViewCellPainter(view, drawer));
    }

    override systemGroup() {
        return CellRenderSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiCellPassSystem];
    }
}
