import {SystemGroup} from "../../engine/core";
import type {PresentationBacklog} from "../../engine/platform/platform";
import {Camera} from "../../engine/rendering/camera";
import {RenderingSystemGroup} from "../../engine/rendering/renderingSystemGroup";
import {ScreenSize} from "../../engine/rendering/screenSize";
import {cameraComponentsOf, RENDER_CAMERA_OVERRIDE_ERROR, RenderCameraOverride, renderCameraComponents, renderTargetCamera, RenderTargetCameras} from "../../engine/rendering/renderCameraOverride";
import {TextColor} from "../../engine/rendering/textColor";
import {DrawnPasses, FrameRedraw} from "../../engine/rendering/frameRedraw";
import {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import {isPartialRedrawPass} from "./partialRedraw";
import {PixelCameraSizingSystem} from "./pixelCameraSizingSystem";
import {PixelFramebuffer} from "./pixelFramebuffer";
import {OPAQUE_ALPHA, TRANSPARENT_ALPHA} from "./pixelPacking";
import {hasNoPixels} from "./pixelPresenter";
import type {PixelPresenter} from "./pixelPresenter";
import {PixelPresenterResource, PixelRenderTargets} from "./pixelPresenterResource";
import type {PixelRenderTarget} from "./pixelPresenterResource";
import {backgroundColorOf, PixelRenderSettings, pixelsPerScreenUnitXOf} from "./pixelRenderSettings";
import {PixelTextRasterizer} from "./pixelTextRasterizer";
import {TransformInterpolationRestoreSystem} from "../../engine/rendering/transformInterpolationRestoreSystem";
import {UiDrawListSystem} from "../../engine/ui/node/uiDrawListSystem";
import {WorldSpaceRenderBoundsComputeSystem} from "../../engine/rendering/worldSpaceRenderBoundsComputeSystem";
import type {System, SystemCtor} from "../../engine/core/system";

const CAMERA_SPEC = {camera: Camera, screenSize: ScreenSize};
const ERROR_TEXT_LEFT_PX = 0;
const ERROR_TEXT_DEPTH = Number.NEGATIVE_INFINITY;
const NO_WALKS = 0;
const SINGLE_CAMERA = 1;
const NOTHING_DRAWN = -1;

interface PixelTargetState {
    readonly framebuffer: PixelFramebuffer;
    readonly presenterResource: PixelPresenterResource;
}

function reportsPresentation(presenter: PixelPresenter): presenter is PixelPresenter & PresentationBacklog {
    return presenter.backlogged !== undefined && presenter.onPresented !== undefined;
}

function multipleCamerasError(cameraCount: number): string {
    return "ERROR: MULTIPLE CAMERA ENTITIES FOUND (" + cameraCount + ")";
}

export class PixelRenderSystemGroup extends SystemGroup {

    private _cameraQuery = this.createEntityQuery([Camera, ScreenSize]);
    private _errorText = new PixelTextRasterizer();
    private _walkCount = NO_WALKS;
    private _presenterBacklog: PresentationBacklog | undefined;
    private readonly _targetCameras = new RenderTargetCameras();
    private readonly _targetStates = new Map<PixelRenderTarget, PixelTargetState>();
    private readonly _targetBacklogs = new Set<PresentationBacklog>();
    private _drawnPresenter: PixelPresenter | undefined;
    private _stopWakingOnResize: (() => void) | undefined;
    private readonly _drawnPasses = new DrawnPasses();
    private _drawnWidthPx = NOTHING_DRAWN;
    private _drawnHeightPx = NOTHING_DRAWN;
    private _drawnBackgroundRgb = NOTHING_DRAWN;
    private _drawnPixelsPerScreenUnitX = NOTHING_DRAWN;
    private _drawnBackgroundAlpha = NOTHING_DRAWN;
    private readonly _changedArea = new SnappedUiRect();

    public get walkCount(): number {
        return this._walkCount;
    }

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [PixelCameraSizingSystem, WorldSpaceRenderBoundsComputeSystem, UiDrawListSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TransformInterpolationRestoreSystem];
    }

    protected onCreate() {
        this.requireQueryOrResourceForUpdate(this._cameraQuery, RenderCameraOverride, PixelRenderTargets);
        this.world.ensureSystemExists(PixelCameraSizingSystem);
    }

    public onDestroy() {
        this._targetCameras.release(this.world);
        PixelPresenterResource.presenterOf(this.world).dispose?.();
    }

    onUpdate() {
        const targets = PixelRenderTargets.targetsOf(this.world);
        if (targets.length > 0) {
            this.renderTargets(targets);
            return;
        }
        this.leaveTargets();
        const presenter = PixelPresenterResource.presenterOf(this.world);
        const size = presenter.size();
        if (presenter.backlogged?.() === true) {
            this.world.wake();
            return;
        }
        if (hasNoPixels(size)) return;
        const framebuffer = this.world.resources.getOrCreate(PixelFramebuffer);
        const settings = this.world.resources.tryGet(PixelRenderSettings);
        const backgroundAlpha = presenter.overlaysScene === true ? TRANSPARENT_ALPHA : OPAQUE_ALPHA;
        const backgroundRgb = backgroundColorOf(settings), pixelsPerScreenUnitX = pixelsPerScreenUnitXOf(settings, size);
        const cameraError = this.cameraError();
        const redrawRequested = this.redrawRequested();
        if (redrawRequested) presenter.forgetPresentedFrame?.();
        const overlaysScene = presenter.overlaysScene === true;
        const holdsPresentedFrame = !overlaysScene || presenter.holdsPresentedFrame === true;
        const sameTarget = !redrawRequested && cameraError === undefined && presenter === this._drawnPresenter && size.widthPx === this._drawnWidthPx
            && size.heightPx === this._drawnHeightPx && backgroundRgb === this._drawnBackgroundRgb && pixelsPerScreenUnitX === this._drawnPixelsPerScreenUnitX
            && backgroundAlpha === this._drawnBackgroundAlpha;
        if (sameTarget && holdsPresentedFrame && this.passesDrawSameAsLastFrame()) {
            presenter.repeatPresentedFrame?.();
            return;
        }
        this.world.wake();
        const changedArea = sameTarget ? this.changedAreaOfPasses(size.widthPx, size.heightPx, pixelsPerScreenUnitX) : undefined;
        if (changedArea === undefined) framebuffer.beginFrame(size, backgroundRgb, pixelsPerScreenUnitX, backgroundAlpha);
        else framebuffer.beginRedraw(changedArea, backgroundRgb, backgroundAlpha);
        if (cameraError === undefined) {
            this._walkCount++;
            this._drawnPasses.remember(this.runningList.systems);
            super.onUpdate();
            this.rememberDrawn(presenter, size.widthPx, size.heightPx, backgroundRgb, pixelsPerScreenUnitX, backgroundAlpha);
        } else {
            this.drawCameraError(framebuffer, cameraError);
            this.forgetDrawn();
        }
        if (changedArea?.isEmpty === true && !overlaysScene) presenter.repeatPresentedFrame?.();
        else presenter.present(framebuffer.toPixelFrame());
    }

    private changedAreaOfPasses(widthPx: number, heightPx: number, pixelsPerScreenUnitX: number): SnappedUiRect | undefined {
        if (!this.runningList.walking) this.applyOrderChanges();
        const passes = this.runningList.systems;
        if (!this._drawnPasses.sameAsLastFrame(passes)) return undefined;
        const changed = this._changedArea.set(widthPx, heightPx, 0, 0);
        for (const pass of passes) {
            const area = isPartialRedrawPass(pass) ? pass.changedAreaSinceLastFrame(widthPx, heightPx, pixelsPerScreenUnitX) : undefined;
            if (area === undefined) return undefined;
            if (area.left >= area.right || area.top >= area.bottom) continue;
            changed.set(Math.min(changed.left, area.left), Math.min(changed.top, area.top), Math.max(changed.right, area.right), Math.max(changed.bottom, area.bottom));
        }
        return changed.isEmpty ? changed.set(0, 0, 0, 0) : changed;
    }

    private passesDrawSameAsLastFrame(): boolean {
        if (!this.runningList.walking) this.applyOrderChanges();
        return this._drawnPasses.drawSameAsLastFrame(this.runningList.systems);
    }

    private rememberDrawn(presenter: PixelPresenter, widthPx: number, heightPx: number, backgroundRgb: number, pixelsPerScreenUnitX: number, backgroundAlpha: number): void {
        this._drawnPresenter = presenter;
        this._drawnWidthPx = widthPx;
        this._drawnHeightPx = heightPx;
        this._drawnBackgroundRgb = backgroundRgb;
        this._drawnPixelsPerScreenUnitX = pixelsPerScreenUnitX;
        this._drawnBackgroundAlpha = backgroundAlpha;
    }

    private forgetDrawn(): void {
        this._drawnPresenter = undefined;
    }

    private cameraError(): string[] | undefined {
        try {
            const camera = renderCameraComponents(this.world, this._cameraQuery, CAMERA_SPEC);
            return camera === undefined ? [RENDER_CAMERA_OVERRIDE_ERROR] : undefined;
        } catch (error) {
            const cameraCount = this._cameraQuery.enabledEntityCount();
            if (cameraCount == 0) return ["ERROR: NO CAMERA ENTITIES FOUND"];
            if (cameraCount > 1) return [multipleCamerasError(cameraCount)];
            return ["ERROR: UNEXPECTED ERROR HAPPENED WITH CAMERA SYSTEM", String(error)];
        }
    }

    private drawCameraError(framebuffer: PixelFramebuffer, lines: readonly string[]): void {
        lines.forEach((line, row) => {
            this._errorText.drawString(framebuffer, line, ERROR_TEXT_LEFT_PX, row * framebuffer.pixelsPerScreenUnitY, ERROR_TEXT_DEPTH, TextColor.DEFAULT, TextColor.DEFAULT);
        });
    }

    private redrawRequested(): boolean {
        return this.world.resources.tryGet(FrameRedraw)?.takeRequest() === true;
    }

    private renderTargets(targets: readonly PixelRenderTarget[]): void {
        this.forgetDrawn();
        this.world.wake();
        if (this.redrawRequested()) for (const target of targets) target.presenter.forgetPresentedFrame?.();
        this.forgetRemovedTargets(targets);
        this.registerTargetBacklogs(targets);
        const resources = this.world.resources;
        const hostPresenter = resources.tryGet(PixelPresenterResource);
        const hostFramebuffer = resources.tryGet(PixelFramebuffer);
        const settings = this.world.resources.tryGet(PixelRenderSettings);
        try {
            for (const target of targets) this.renderTarget(target, settings);
        } finally {
            if (hostPresenter !== undefined) resources.insert(hostPresenter);
            if (hostFramebuffer !== undefined) resources.insert(hostFramebuffer);
        }
    }

    private renderTarget(target: PixelRenderTarget, settings: PixelRenderSettings | undefined): void {
        const presenter = target.presenter;
        const size = presenter.size();
        if (presenter.backlogged?.() === true || hasNoPixels(size)) return;
        const camera = renderTargetCamera(target.camera, this._cameraQuery);
        const cameraCount = target.camera === undefined ? this._cameraQuery.enabledEntityCount() : SINGLE_CAMERA;
        const cameraLive = camera !== undefined && cameraComponentsOf(this.world, camera, CAMERA_SPEC) !== undefined;
        if (!cameraLive && cameraCount <= SINGLE_CAMERA) return;
        const state = this.targetState(target);
        const resources = this.world.resources;
        resources.insert(state.presenterResource);
        resources.insert(state.framebuffer);
        const framebuffer = state.framebuffer;
        const backgroundAlpha = presenter.overlaysScene === true ? TRANSPARENT_ALPHA : OPAQUE_ALPHA;
        framebuffer.beginFrame(size, backgroundColorOf(settings), pixelsPerScreenUnitXOf(settings, size), backgroundAlpha);
        if (cameraLive) {
            this._targetCameras.lend(this.world, camera!, target);
            this._walkCount++;
            super.onUpdate();
        } else {
            this.drawCameraError(framebuffer, [multipleCamerasError(cameraCount)]);
        }
        presenter.present(framebuffer.toPixelFrame());
    }

    private targetState(target: PixelRenderTarget): PixelTargetState {
        let state = this._targetStates.get(target);
        if (state === undefined) {
            state = {framebuffer: new PixelFramebuffer(), presenterResource: new PixelPresenterResource(target.presenter)};
            this._targetStates.set(target, state);
        }
        return state;
    }

    private forgetRemovedTargets(targets: readonly PixelRenderTarget[]): void {
        for (const target of this._targetStates.keys()) if (!targets.includes(target)) this._targetStates.delete(target);
    }

    private registerTargetBacklogs(targets: readonly PixelRenderTarget[]): void {
        const backlogs = this.world.presenterBacklogs;
        for (const backlog of this._targetBacklogs) {
            if (targets.some(target => target.presenter === backlog)) continue;
            backlogs.remove(backlog);
            this._targetBacklogs.delete(backlog);
        }
        for (const target of targets) {
            const presenter = target.presenter;
            if (!reportsPresentation(presenter) || presenter === this._presenterBacklog || this._targetBacklogs.has(presenter)) continue;
            backlogs.add(presenter);
            this._targetBacklogs.add(presenter);
        }
    }

    private unregisterTargetBacklogs(): void {
        for (const backlog of this._targetBacklogs) this.world.presenterBacklogs.remove(backlog);
        this._targetBacklogs.clear();
    }

    private leaveTargets(): void {
        this._targetCameras.release(this.world);
        this._targetStates.clear();
        this.unregisterTargetBacklogs();
    }

    override onEnable(): void {
        this.forgetDrawn();
        this.world.renderers.add("cpu");
        super.onEnable();
        const presenter = PixelPresenterResource.presenterOf(this.world);
        presenter.start();
        this._stopWakingOnResize = presenter.onResize(() => this.world.wake());
        if (reportsPresentation(presenter)) {
            this._presenterBacklog = presenter;
            this.world.presenterBacklogs.add(presenter);
        }
        this.update();
    }

    override onDisable(): void {
        PixelPresenterResource.presenterOf(this.world).stop();
        this._stopWakingOnResize?.();
        this._stopWakingOnResize = undefined;
        if (this._presenterBacklog !== undefined) {
            this.world.presenterBacklogs.remove(this._presenterBacklog);
            this._presenterBacklog = undefined;
        }
        this.leaveTargets();
        super.onDisable();
        this.world.renderers.remove("cpu");
    }
}
