import type {System, SystemCtor} from "../../../engine/core/system";
import {FlatObjectPassSystem} from "../../../engine/rendering/flatObjectPassSystem";
import type {RenderPassCtor, RenderPassKind} from "../../../engine/rendering/renderPasses";
import {renderTargetDrawsWorld} from "../../../engine/rendering/renderCameraOverride";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../../engine/rendering/screenUnits";
import {Sprite} from "../../../engine/rendering/2d/sprite";
import {SpriteCrowd} from "../../../engine/rendering/2d/spriteCrowd";
import {SpriteBoundsSystem} from "../../../engine/rendering/2d/spriteBoundsSystem";
import {CellGrid} from "../cellGrid";
import {CellRenderSystemGroup} from "../cellRenderSystemGroup";
import {UiCellPassSystem} from "../uiCellPassSystem";
import {SpriteCellPassSettings} from "./spriteCellPassSettings";
import {SpriteCellRasterizer} from "./spriteCellRasterizer";
import {imageAtOnePixelPerUnit} from "./spriteUnitImages";

export class SpriteCellPassSystem extends FlatObjectPassSystem<Sprite> {
    public static readonly renderPass: RenderPassKind = "sprites";

    private readonly _rasterizer = new SpriteCellRasterizer();

    public constructor() {
        super(Sprite, SpriteBoundsSystem);
    }

    override systemGroup() {
        return CellRenderSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiCellPassSystem];
    }

    protected override onCreate() {
        this.requireResourceForUpdate(SpriteCellPassSettings);
        super.onCreate();
    }

    onUpdate() {
        if (!renderTargetDrawsWorld(this.world)) return;
        const grid = this.world.resources.tryGet(CellGrid);
        if (!grid) return;
        const view = this.cameraViewOrUndefined();
        if (view === undefined) return;

        const columns = view.widthUnits | 0, rows = (view.heightUnits / SCREEN_UNIT_HEIGHT_PER_WIDTH) | 0;
        this._rasterizer.beginFrame(grid.screenBuffer, columns, rows, this.world.resources.get(SpriteCellPassSettings).toRasterizerConfig());
        this.drawObjectsIn(view);
        this.world.resources.tryGet(SpriteCrowd)?.paintInto(this, view);
        this._rasterizer.endFrame();
    }

    public override drawObject({image, tint, opacity}: Sprite, xFromViewLeft: number, yFromViewTop: number, depth: number): void {
        if (image !== undefined) this._rasterizer.blitSprite(imageAtOnePixelPerUnit(image), Math.floor(xFromViewLeft), Math.floor(yFromViewTop), depth, tint, opacity);
    }
}

export const CELLS_SPRITE_PASSES: readonly RenderPassCtor[] = [SpriteCellPassSystem];
