import type {System, SystemCtor} from "../../engine/core";
import type {RenderPassCtor, RenderPassKind} from "../../engine/rendering/renderPasses";
import {UiLines} from "../../engine/ui/lines/uiLines";
import {UiLinesDrawer} from "../../engine/ui/lines/uiLinesDrawer";
import {UiContentPassSystem} from "../../engine/ui/node/uiContentPassSystem";
import {CellRenderSystemGroup} from "./cellRenderSystemGroup";
import {UiCellPassSystem} from "./uiCellPassSystem";
import {UiLinesCellPainter} from "./uiLinesCellPainter";

export class UiLinesCellPassSystem extends UiContentPassSystem {
    public static readonly renderPass: RenderPassKind = "uiLines";

    protected readonly drawer = new UiLinesDrawer(this, lines => new UiLinesCellPainter(lines));

    public constructor() {
        super(UiLines);
    }

    override systemGroup() {
        return CellRenderSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiCellPassSystem];
    }
}

export const CELLS_UI_LINES_PASSES: readonly RenderPassCtor[] = [UiLinesCellPassSystem];
