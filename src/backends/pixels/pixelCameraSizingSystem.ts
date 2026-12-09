import {System} from "../../engine/core";
import type {Entity} from "../../engine/core";
import {Camera} from "../../engine/rendering/camera";
import {RenderingSystemGroup} from "../../engine/rendering/renderingSystemGroup";
import {ScreenSize} from "../../engine/rendering/screenSize";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../engine/rendering/screenUnits";
import {cameraComponentsOf, RenderCameraOverride, renderCameraComponents, renderCameraEntity, renderTargetCamera} from "../../engine/rendering/renderCameraOverride";
import {PixelPresenterResource, PixelRenderTargets} from "./pixelPresenterResource";
import type {PixelRenderTarget} from "./pixelPresenterResource";
import {hasNoPixels} from "./pixelPresenter";
import type {PixelPresenterSize} from "./pixelPresenter";
import {PixelRenderSettings, pixelsPerScreenUnitXOf} from "./pixelRenderSettings";
import {UiLayoutSystem} from "../../engine/ui/node/uiLayoutSystem";
import {WorldSpaceRenderBoundsComputeSystem} from "../../engine/rendering/worldSpaceRenderBoundsComputeSystem";
import type {SystemCtor} from "../../engine/core/system";

const NO_SCALE_APPLIED = 0;
const SCREEN_SIZE_SPEC = {screenSize: ScreenSize};

export interface PixelScreenSize {
    readonly x: number;
    readonly y: number;
}

interface TargetSizing {
    stale: boolean;
    sizedCamera: Entity | undefined;
    appliedPixelsPerScreenUnitX: number;
    readonly stopWatchingResize: () => void;
}

export class PixelCameraSizingSystem extends System {
    private _cameraQuery = this.createEntityQuery([Camera, ScreenSize]);
    private _sizeStale: boolean = true;
    private _sizedCamera: Entity | undefined;
    private _appliedPixelsPerScreenUnitX = NO_SCALE_APPLIED;
    private _stopWatchingResize: (() => void) | undefined;
    private readonly _targetSizings = new Map<PixelRenderTarget, TargetSizing>();

    public static screenSizeFor({widthPx, heightPx}: PixelPresenterSize, pixelsPerScreenUnitX: number): PixelScreenSize {
        return {x: widthPx / pixelsPerScreenUnitX, y: heightPx / (pixelsPerScreenUnitX * SCREEN_UNIT_HEIGHT_PER_WIDTH)};
    }

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [WorldSpaceRenderBoundsComputeSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    protected onCreate() {
        this.requireQueryOrResourceForUpdate(this._cameraQuery, RenderCameraOverride, PixelRenderTargets);
        this._stopWatchingResize = PixelPresenterResource.presenterOf(this.world).onResize(() => {
            this._sizeStale = true;
        });
    }

    protected onDestroy() {
        this._stopWatchingResize?.();
        this._stopWatchingResize = undefined;
        this.forgetTargets();
    }

    onUpdate() {
        const settings = this.world.resources.tryGet(PixelRenderSettings);
        const targets = PixelRenderTargets.targetsOf(this.world);
        if (targets.length > 0) {
            this.sizeTargets(targets, settings);
            return;
        }
        if (this.forgetTargets()) return;
        const pixelsPerScreenUnitX = pixelsPerScreenUnitXOf(settings, PixelPresenterResource.presenterOf(this.world).size());
        const camera = renderCameraEntity(this.world, this._cameraQuery);
        const sameCamera = camera === undefined || camera === this._sizedCamera;
        if (!this._sizeStale && sameCamera && pixelsPerScreenUnitX === this._appliedPixelsPerScreenUnitX) return;
        this._sizeStale = false;
        this._sizedCamera = camera;
        this._appliedPixelsPerScreenUnitX = pixelsPerScreenUnitX;
        this.refreshSize(pixelsPerScreenUnitX);
    }

    onEnable(): void {
        this._sizeStale = true;
        for (const sizing of this._targetSizings.values()) sizing.stale = true;
    }

    private sizeTargets(targets: readonly PixelRenderTarget[], settings: PixelRenderSettings | undefined): void {
        this.forgetRemovedTargets(targets);
        this._appliedPixelsPerScreenUnitX = NO_SCALE_APPLIED;
        for (const target of targets) {
            const sizing = this.targetSizing(target);
            const camera = renderTargetCamera(target.camera, this._cameraQuery);
            const presented = target.presenter.size();
            const pixelsPerScreenUnitX = pixelsPerScreenUnitXOf(settings, presented);
            const unitChanged = pixelsPerScreenUnitX !== sizing.appliedPixelsPerScreenUnitX;
            if (camera === undefined || (!sizing.stale && !unitChanged && camera === sizing.sizedCamera)) continue;
            const screenSize = cameraComponentsOf(this.world, camera, SCREEN_SIZE_SPEC)?.screenSize;
            if (hasNoPixels(presented) || screenSize === undefined) {
                sizing.stale = true;
                continue;
            }
            sizing.stale = false;
            sizing.sizedCamera = camera;
            sizing.appliedPixelsPerScreenUnitX = pixelsPerScreenUnitX;
            const {x, y} = PixelCameraSizingSystem.screenSizeFor(presented, pixelsPerScreenUnitX);
            if (screenSize.x === x && screenSize.y === y) continue;
            screenSize.x = x;
            screenSize.y = y;
        }
    }

    private targetSizing(target: PixelRenderTarget): TargetSizing {
        let sizing = this._targetSizings.get(target);
        if (sizing === undefined) {
            const created: TargetSizing = {
                stale: true,
                sizedCamera: undefined,
                appliedPixelsPerScreenUnitX: NO_SCALE_APPLIED,
                stopWatchingResize: target.presenter.onResize(() => {
                    created.stale = true;
                }),
            };
            this._targetSizings.set(target, sizing = created);
        }
        return sizing;
    }

    private forgetRemovedTargets(targets: readonly PixelRenderTarget[]): void {
        for (const [target, sizing] of this._targetSizings) {
            if (targets.includes(target)) continue;
            sizing.stopWatchingResize();
            this._targetSizings.delete(target);
        }
    }

    private forgetTargets(): boolean {
        if (this._targetSizings.size === 0) return false;
        for (const sizing of this._targetSizings.values()) sizing.stopWatchingResize();
        this._targetSizings.clear();
        this._sizeStale = true;
        return true;
    }

    private refreshSize(pixelsPerScreenUnitX: number) {
        const presented = PixelPresenterResource.presenterOf(this.world).size();
        const cameraEntity = renderCameraComponents(this.world, this._cameraQuery, SCREEN_SIZE_SPEC);
        if (cameraEntity === undefined || hasNoPixels(presented)) {
            this._sizeStale = true;
            return;
        }
        const {x, y} = PixelCameraSizingSystem.screenSizeFor(presented, pixelsPerScreenUnitX);
        const screenSize = cameraEntity.screenSize;
        if (screenSize.x === x && screenSize.y === y) return;
        screenSize.x = x;
        screenSize.y = y;
    }
}
