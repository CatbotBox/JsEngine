import {SystemGroup} from "../../engine/core";
import {Camera} from "../../engine/rendering/camera";
import {TextColor} from "../../engine/rendering/textColor";
import {DrawnPasses, FrameRedraw} from "../../engine/rendering/frameRedraw";
import {CellCameraSizingSystem} from "./cellCameraSizingSystem";
import {CellGrid} from "./cellGrid";
import type {ScreenBuffer} from "./screenBuffer";
import {CellRenderSettings} from "./cellRenderSettings";
import {RenderingSystemGroup} from "../../engine/rendering/renderingSystemGroup";
import {ScreenSize} from "../../engine/rendering/screenSize";
import type {RenderCameraRow} from "../../engine/rendering/renderCameraOverride";
import {cameraComponentsOf, RENDER_CAMERA_OVERRIDE_ERROR, RenderCameraOverride, renderCameraComponents, renderTargetCamera, RenderTargetCameras} from "../../engine/rendering/renderCameraOverride";
import {CellPresenterResource, CellRenderTargets} from "./cellPresenterResource";
import type {CellRenderTarget} from "./cellPresenterResource";
import type {CellPresenter, CellRepaint} from "./cellPresenter";
import {TransformInterpolationRestoreSystem} from "../../engine/rendering/transformInterpolationRestoreSystem";
import {UiDrawListSystem} from "../../engine/ui/node/uiDrawListSystem";
import {WorldSpaceRenderBoundsComputeSystem} from "../../engine/rendering/worldSpaceRenderBoundsComputeSystem";
import type {System, SystemCtor} from "../../engine/core/system";

const CAMERA_SPEC = {camera: Camera, screenSize: ScreenSize};
const ERROR_TEXT_COLUMN = 0;
const ERROR_TEXT_DEPTH = Number.NEGATIVE_INFINITY;
const NO_WALKS = 0;
const SINGLE_CAMERA = 1;
const NOTHING_DRAWN = -1;

type CellCamera = RenderCameraRow<typeof CAMERA_SPEC>;

interface MutableBackgroundStyle {
    glyph: number;
    foreground: TextColor;
    background: TextColor;
}

interface CellTargetState {
    readonly grid: CellGrid;
    repaint: CellRepaint;
}

function multipleCamerasError(cameraCount: number): string {
    return "ERROR: MULTIPLE CAMERA ENTITIES FOUND (" + cameraCount + ")";
}

export class CellRenderSystemGroup extends SystemGroup {

    private _cameraQuery = this.createEntityQuery([Camera, ScreenSize]);

    private _repaint: CellRepaint = "full";
    private _backgroundStyle: MutableBackgroundStyle = {...CellRenderSettings.DEFAULT_BACKGROUND_STYLE};
    private _walkCount = NO_WALKS;
    private readonly _targetCameras = new RenderTargetCameras();
    private readonly _targetStates = new Map<CellRenderTarget, CellTargetState>();
    private _drawnPresenter: CellPresenter | undefined;
    private _stopWakingOnResize: (() => void) | undefined;
    private readonly _drawnPasses = new DrawnPasses();
    private _drawnColumns = NOTHING_DRAWN;
    private _drawnRows = NOTHING_DRAWN;
    private readonly _drawnBackgroundStyle: MutableBackgroundStyle = {...CellRenderSettings.DEFAULT_BACKGROUND_STYLE};

    public get walkCount(): number {
        return this._walkCount;
    }

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [CellCameraSizingSystem, WorldSpaceRenderBoundsComputeSystem, UiDrawListSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TransformInterpolationRestoreSystem];
    }

    protected onCreate() {
        this.requireQueryOrResourceForUpdate(this._cameraQuery, RenderCameraOverride, CellRenderTargets)
        this.world.ensureSystemExists(CellCameraSizingSystem);
    }

    public onDestroy() {
        this._targetCameras.release(this.world);
        CellPresenterResource.presenterOf(this.world).dispose?.();
    }

    onUpdate() {
        const targets = CellRenderTargets.targetsOf(this.world);
        if (targets.length > 0) {
            this.renderTargets(targets);
            return;
        }
        this.leaveTargets();
        const presenter = CellPresenterResource.presenterOf(this.world);
        if (presenter.backlogged?.() === true) {
            this._repaint = "full";
            this.world.wake();
            return;
        }
        const grid = this.world.resources.getOrCreate(CellGrid);
        const screenBuffer = grid.screenBuffer;
        const backgroundStyle = this.refreshBackgroundStyle();
        const redrawRequested = this.world.resources.tryGet(FrameRedraw)?.takeRequest() === true;
        const camera = this.cameraOrError();
        if (!redrawRequested && this.drawsSameAsLastFrame(presenter, camera, backgroundStyle)) return;
        this.world.wake();

        if (!Array.isArray(camera)) {
            screenBuffer.beginFrame(camera, backgroundStyle);
            this._walkCount++;
            this._drawnPasses.remember(this.runningList.systems);
            super.onUpdate();
            this.rememberDrawn(presenter, camera, backgroundStyle);
            presenter.present(screenBuffer.toCellFrame(), this._repaint);
        } else {
            this.drawCameraError(screenBuffer, backgroundStyle, presenter, camera);
            this.forgetDrawn();
            presenter.present(screenBuffer.toCellFrame(), "full");
        }
        this._repaint = "changes";
        grid.swapBuffer();
    }

    private drawsSameAsLastFrame(presenter: CellPresenter, camera: CellCamera | string[], backgroundStyle: MutableBackgroundStyle): boolean {
        if (Array.isArray(camera) || presenter !== this._drawnPresenter) return false;
        const drawn = this._drawnBackgroundStyle, screenSize = camera.screenSize;
        const sameFrame = screenSize.x === this._drawnColumns && screenSize.y === this._drawnRows && backgroundStyle.glyph === drawn.glyph
            && backgroundStyle.foreground === drawn.foreground && backgroundStyle.background === drawn.background;
        if (!sameFrame) return false;
        if (!this.runningList.walking) this.applyOrderChanges();
        return this._drawnPasses.drawSameAsLastFrame(this.runningList.systems);
    }

    private rememberDrawn(presenter: CellPresenter, camera: CellCamera, backgroundStyle: MutableBackgroundStyle): void {
        this._drawnPresenter = presenter;
        this._drawnColumns = camera.screenSize.x;
        this._drawnRows = camera.screenSize.y;
        Object.assign(this._drawnBackgroundStyle, backgroundStyle);
    }

    private forgetDrawn(): void {
        this._drawnPresenter = undefined;
    }

    private refreshBackgroundStyle(): MutableBackgroundStyle {
        const style = this._backgroundStyle;
        const settings = this.world.resources.tryGet(CellRenderSettings);
        if (settings === undefined) {
            const fallback = CellRenderSettings.DEFAULT_BACKGROUND_STYLE;
            style.glyph = fallback.glyph;
            style.foreground = fallback.foreground;
            style.background = fallback.background;
        } else {
            style.glyph = settings.backgroundGlyphCodePoint();
            style.foreground = settings.backgroundGlyphColor;
            style.background = settings.backgroundColor;
        }
        return style;
    }

    private cameraOrError(): CellCamera | string[] {
        try {
            return renderCameraComponents(this.world, this._cameraQuery, CAMERA_SPEC) ?? [RENDER_CAMERA_OVERRIDE_ERROR];
        } catch (error) {
            const cameraCount = this._cameraQuery.enabledEntityCount();
            if (cameraCount == 0) return ["ERROR: NO CAMERA ENTITIES FOUND"];
            if (cameraCount > 1) return [multipleCamerasError(cameraCount)];
            return ["ERROR: UNEXPECTED ERROR HAPPENED WITH CAMERA SYSTEM", String(error)];
        }
    }

    private renderTargets(targets: readonly CellRenderTarget[]): void {
        this.forgetDrawn();
        this.world.wake();
        this.forgetRemovedTargets(targets);
        const backgroundStyle = this.refreshBackgroundStyle();
        const resources = this.world.resources;
        const hostGrid = resources.tryGet(CellGrid);
        try {
            for (const target of targets) this.renderTarget(target, backgroundStyle);
        } finally {
            if (hostGrid !== undefined) resources.insert(hostGrid);
        }
    }

    private renderTarget(target: CellRenderTarget, backgroundStyle: MutableBackgroundStyle): void {
        const state = this.targetState(target);
        const presenter = target.presenter;
        const size = CellCameraSizingSystem.frameSizeFor(presenter.size());
        if (presenter.backlogged?.() === true || size.x <= 0 || size.y <= 0) {
            state.repaint = "full";
            return;
        }
        const camera = renderTargetCamera(target.camera, this._cameraQuery);
        const cameraCount = target.camera === undefined ? this._cameraQuery.enabledEntityCount() : SINGLE_CAMERA;
        const components = camera === undefined ? undefined : cameraComponentsOf(this.world, camera, CAMERA_SPEC);
        if (components === undefined && cameraCount <= SINGLE_CAMERA) return;
        const grid = state.grid;
        this.world.resources.insert(grid);
        const screenBuffer = grid.screenBuffer;
        if (components !== undefined) {
            screenBuffer.beginFrame(components, backgroundStyle);
            this._targetCameras.lend(this.world, camera!, target);
            this._walkCount++;
            super.onUpdate();
            presenter.present(screenBuffer.toCellFrame(), state.repaint);
        } else {
            this.drawCameraError(screenBuffer, backgroundStyle, presenter, [multipleCamerasError(cameraCount)]);
            presenter.present(screenBuffer.toCellFrame(), "full");
        }
        state.repaint = "changes";
        grid.swapBuffer();
    }

    private targetState(target: CellRenderTarget): CellTargetState {
        let state = this._targetStates.get(target);
        if (state === undefined) {
            state = {grid: new CellGrid(), repaint: "full"};
            this._targetStates.set(target, state);
        }
        return state;
    }

    private forgetRemovedTargets(targets: readonly CellRenderTarget[]): void {
        for (const target of this._targetStates.keys()) if (!targets.includes(target)) this._targetStates.delete(target);
    }

    private leaveTargets(): void {
        this._targetCameras.release(this.world);
        if (this._targetStates.size === 0) return;
        this._targetStates.clear();
        this._repaint = "full";
    }

    private drawCameraError(screenBuffer: ScreenBuffer, backgroundStyle: MutableBackgroundStyle, presenter: CellPresenter, lines: readonly string[]): void {
        screenBuffer.beginFrame({screenSize: CellCameraSizingSystem.frameSizeFor(presenter.size())}, backgroundStyle);
        lines.forEach((line, row) => {
            screenBuffer.writeText(line, ERROR_TEXT_COLUMN, row, ERROR_TEXT_DEPTH, TextColor.DEFAULT, TextColor.DEFAULT);
        });
    }

    override onEnable(): void {
        this.world.renderers.add("cpu");
        super.onEnable();
        const presenter = CellPresenterResource.presenterOf(this.world);
        presenter.start();
        this._stopWakingOnResize = presenter.onResize(() => this.world.wake());
        this._repaint = "full";
        this.forgetDrawn();
        this.update();
    }

    override onDisable(): void {
        this.leaveTargets();
        CellPresenterResource.presenterOf(this.world).stop();
        this._stopWakingOnResize?.();
        this._stopWakingOnResize = undefined;
        super.onDisable();
        this.world.renderers.remove("cpu");
    }
}
