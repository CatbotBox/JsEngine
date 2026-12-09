import {System} from "../../engine/core";
import {RenderingSystemGroup} from "../../engine/rendering/renderingSystemGroup";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../engine/rendering/screenUnits";
import {UiRect} from "../../engine/ui/node/uiRect";
import {UiScaleSnapping} from "../../engine/ui/node/uiScaleSnapping";
import type {UiScaleRule} from "../../engine/ui/node/uiScaleSnapping";
import {PixelRenderSettings, pixelsPerScreenUnitXOf} from "./pixelRenderSettings";
import {PixelCameraSizingSystem} from "./pixelCameraSizingSystem";
import {PixelPresenterResource} from "./pixelPresenterResource";
import {UiLayoutSystem} from "../../engine/ui/node/uiLayoutSystem";
import type {SystemCtor} from "../../engine/core/system";

const MIN_UNIT_WIDTH_PX = 1;
const NO_RULE_INSTALLED = 0;

export function uiUnitWidthPx(scale: number, pixelsPerScreenUnitX: number): number {
    return Math.max(MIN_UNIT_WIDTH_PX, Math.round(scale * pixelsPerScreenUnitX));
}

export class WholePixelUiScaleRule implements UiScaleRule {
    public constructor(public readonly pixelsPerScreenUnitX: number) {
    }

    public effectiveScale(requestedScale: number): number {
        return uiUnitWidthPx(requestedScale, this.pixelsPerScreenUnitX) / this.pixelsPerScreenUnitX;
    }

    public deviceUnitsPerUiUnitX(effectiveScale: number): number {
        return uiUnitWidthPx(effectiveScale, this.pixelsPerScreenUnitX);
    }

    public deviceUnitsPerUiUnitY(effectiveScale: number): number {
        return uiUnitWidthPx(effectiveScale, this.pixelsPerScreenUnitX) * SCREEN_UNIT_HEIGHT_PER_WIDTH;
    }
}

export class UiPixelScaleSnappingSystem extends System {
    private readonly _nodes = this.createEntityQuery([UiRect]);
    private _rulePixelsPerScreenUnitX = NO_RULE_INSTALLED;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [PixelCameraSizingSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._nodes);
        this.useCurrentUnit();
    }

    onUpdate() {
        this.useCurrentUnit();
    }

    private useCurrentUnit(): void {
        const pixelsPerScreenUnitX = pixelsPerScreenUnitXOf(this.world.resources.tryGet(PixelRenderSettings), PixelPresenterResource.presenterOf(this.world).size());
        if (pixelsPerScreenUnitX === this._rulePixelsPerScreenUnitX) return;
        this._rulePixelsPerScreenUnitX = pixelsPerScreenUnitX;
        this.world.resources.getOrCreate(UiScaleSnapping).use(new WholePixelUiScaleRule(pixelsPerScreenUnitX));
    }
}
