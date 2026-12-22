import type {System, SystemCtor} from "../../../engine/core/system";
import {FlatObjectPassSystem} from "../../../engine/rendering/flatObjectPassSystem";
import type {RenderPassCtor, RenderPassKind} from "../../../engine/rendering/renderPasses";
import {renderTargetDrawsWorld} from "../../../engine/rendering/renderCameraOverride";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../../engine/rendering/screenUnits";
import {TextSprite} from "../../../engine/rendering/textSprite";
import {TextSpriteBoundsSystem} from "../../../engine/rendering/textSpriteBoundsSystem";
import {CellGrid} from "../cellGrid";
import {CellRenderSystemGroup} from "../cellRenderSystemGroup";
import type {ScreenBuffer} from "../screenBuffer";
import {UiCellPassSystem} from "../uiCellPassSystem";

export class TextSpriteCellPassSystem extends FlatObjectPassSystem<TextSprite> {
    public static readonly renderPass: RenderPassKind = "worldText";

    private _screenBuffer!: ScreenBuffer;

    public constructor() {
        super(TextSprite, TextSpriteBoundsSystem);
    }

    override systemGroup() {
        return CellRenderSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiCellPassSystem];
    }

    onUpdate() {
        if (!renderTargetDrawsWorld(this.world)) return;
        const grid = this.world.resources.tryGet(CellGrid);
        if (!grid) return;
        const view = this.cameraViewOrUndefined();
        if (view === undefined) return;
        this._screenBuffer = grid.screenBuffer;
        this.drawObjectsIn(view);
    }

    protected override drawObject(text: TextSprite, xFromViewLeft: number, yFromViewTop: number, depth: number): void {
        this._screenBuffer.blit(text, Math.floor(xFromViewLeft), Math.floor(yFromViewTop / SCREEN_UNIT_HEIGHT_PER_WIDTH), depth);
    }
}

export const CELLS_WORLD_TEXT_PASSES: readonly RenderPassCtor[] = [TextSpriteCellPassSystem];
