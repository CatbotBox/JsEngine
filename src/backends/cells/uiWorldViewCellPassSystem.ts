import type {System, SystemCtor} from "../../engine/core";
import type {RenderPassCtor, RenderPassKind} from "../../engine/rendering/renderPasses";
import {UiWorldViewPassSystem} from "../../engine/ui/node/uiWorldViewPassSystem";
import {provideHostedCells} from "./hostedCellPresenter";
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

    protected override onCreate(): void {
        super.onCreate();
        provideHostedCells(this.world);
    }
}

export const CELLS_UI_WORLD_VIEW_PASSES: readonly RenderPassCtor[] = [UiWorldViewCellPassSystem];
