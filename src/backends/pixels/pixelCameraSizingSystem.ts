import type {System, SystemCtor} from "../../engine/core/system";
import {CameraSizingSystem} from "../../engine/rendering/cameraSizingSystem";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../engine/rendering/screenUnits";
import {UiLayoutSystem} from "../../engine/ui/node/uiLayoutSystem";
import type {PixelPresenter, PixelPresenterSize} from "./pixelPresenter";
import {PixelPresenterResource, PixelRenderTargets} from "./pixelPresenterResource";
import type {PixelRenderTarget} from "./pixelPresenterResource";
import {PixelRenderSettings, pixelsPerScreenUnitXOf} from "./pixelRenderSettings";

const RETRIES_EMPTY_SIZES = true;

export interface PixelScreenSize {
    readonly x: number;
    readonly y: number;
}

export class PixelCameraSizingSystem extends CameraSizingSystem<PixelPresenter> {
    public constructor() {
        super(PixelRenderTargets, RETRIES_EMPTY_SIZES);
    }

    public static screenSizeFor({widthPx, heightPx}: PixelPresenterSize, pixelsPerScreenUnitX: number): PixelScreenSize {
        return {x: widthPx / pixelsPerScreenUnitX, y: heightPx / (pixelsPerScreenUnitX * SCREEN_UNIT_HEIGHT_PER_WIDTH)};
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    protected override hostPresenter(): PixelPresenter {
        return PixelPresenterResource.presenterOf(this.world);
    }

    protected override renderTargets(): readonly PixelRenderTarget[] {
        return PixelRenderTargets.targetsOf(this.world);
    }

    protected override scaleOf(presenter: PixelPresenter): number {
        return pixelsPerScreenUnitXOf(this.world.resources.tryGet(PixelRenderSettings), presenter.size());
    }

    protected override sizeOf(presenter: PixelPresenter, pixelsPerScreenUnitX: number): PixelScreenSize {
        return PixelCameraSizingSystem.screenSizeFor(presenter.size(), pixelsPerScreenUnitX);
    }
}
