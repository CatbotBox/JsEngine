import {System} from "../../engine/core";
import type {SystemCtor} from "../../engine/core";
import type {RenderPassKind} from "../../engine/rendering/renderPasses";
import {UiLines} from "../../engine/ui/lines/uiLines";
import {UiLinesDrawer} from "../../engine/ui/lines/uiLinesDrawer";
import {UiContentDrawers} from "../../engine/ui/node/uiContentDrawers";
import {CellRenderSystemGroup} from "./cellRenderSystemGroup";
import {UiCellPassSystem} from "./uiCellPassSystem";
import {UiLinesCellPainter} from "./uiLinesCellPainter";
import type {RedrawAwarePass} from "../../engine/rendering/frameRedraw";

export class UiLinesCellPassSystem extends System implements RedrawAwarePass {
    public static readonly renderPass: RenderPassKind = "uiLines";

    private readonly _lines = this.createEntityQuery([UiLines]);
    private readonly _drawer = new UiLinesDrawer(this, lines => new UiLinesCellPainter(lines));

    public drawsSameAsLastFrame(): boolean {
        return true;
    }

    override systemGroup() {
        return CellRenderSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiCellPassSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._lines);
        this.world.resources.getOrCreate(UiContentDrawers).add(this._drawer);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiContentDrawers)?.remove(this._drawer);
    }

    onUpdate() {
    }
}
