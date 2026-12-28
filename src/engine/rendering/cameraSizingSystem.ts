import {System} from "../core";
import type {Entity, Resource} from "../core";
import type {ResourceCtor} from "../core/resource";
import type {SystemCtor} from "../core/system";
import {Camera} from "./camera";
import {cameraComponentsOf, RenderCameraOverride, renderCameraComponents, renderCameraEntity, renderTargetCamera} from "./renderCameraOverride";
import type {RenderTarget} from "./renderCameraOverride";
import {RenderingSystemGroup} from "./renderingSystemGroup";
import {NO_COVERED_SCREEN_EDGES} from "./coveredScreenEdges";
import type {CoveredScreenEdges} from "./coveredScreenEdges";
import {coverScreenEdges} from "./screenSafeArea";
import {ScreenSize} from "./screenSize";
import {WorldSpaceRenderBoundsComputeSystem} from "./worldSpaceRenderBoundsComputeSystem";

const SCREEN_SIZE_SPEC = {screenSize: ScreenSize};
const NO_LENGTH = 0;
export const UNSCALED = 0;

export interface ScreenUnits {
    readonly x: number;
    readonly y: number;
}

export interface ResizablePresenter {
    onResize(listener: () => void): () => void;
    safeArea?(): CoveredScreenEdges | undefined;
}

export interface PresentedRenderTarget<P> extends RenderTarget {
    readonly presenter: P;
}

class CameraSizing {
    public stale = true;
    public sizedCamera: Entity | undefined;
    public appliedScale = UNSCALED;
    private stopWatchingResize: (() => void) | undefined;

    public follow(presenter: ResizablePresenter): this {
        this.stopWatchingResize = presenter.onResize(() => {
            this.stale = true;
        });
        return this;
    }

    public unfollow(): void {
        this.stopWatchingResize?.();
        this.stopWatchingResize = undefined;
    }

    public fits(camera: Entity, scale: number): boolean {
        return !this.stale && scale === this.appliedScale && camera === this.sizedCamera;
    }

    public apply(camera: Entity, scale: number): void {
        this.stale = false;
        this.sizedCamera = camera;
        this.appliedScale = scale;
    }
}

function isEmpty({x, y}: ScreenUnits): boolean {
    return x <= NO_LENGTH || y <= NO_LENGTH;
}

function writeScreenSize(screenSize: ScreenSize, {x, y}: ScreenUnits): void {
    if (screenSize.x === x && screenSize.y === y) return;
    screenSize.x = x;
    screenSize.y = y;
}

export abstract class CameraSizingSystem<P extends ResizablePresenter> extends System {
    private readonly _cameraQuery = this.createEntityQuery([Camera, ScreenSize]);
    private readonly _targetSizings = new Map<PresentedRenderTarget<P>, CameraSizing>();
    private readonly _hostSizing = new CameraSizing();

    protected constructor(private readonly targetsResource: ResourceCtor<Resource>, private readonly retriesEmptySizes: boolean) {
        super();
    }

    protected abstract hostPresenter(): P;

    protected abstract renderTargets(): readonly PresentedRenderTarget<P>[];

    protected abstract scaleOf(presenter: P): number;

    protected abstract sizeOf(presenter: P, scale: number): ScreenUnits;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [WorldSpaceRenderBoundsComputeSystem];
    }

    protected override onCreate(): void {
        this.requireQueryOrResourceForUpdate(this._cameraQuery, RenderCameraOverride, this.targetsResource);
        this._hostSizing.follow(this.hostPresenter());
    }

    protected override onDestroy(): void {
        this._hostSizing.unfollow();
        this.forgetTargets();
    }

    onUpdate() {
        const targets = this.renderTargets();
        if (targets.length > 0) {
            coverScreenEdges(this.world, NO_COVERED_SCREEN_EDGES);
            this.sizeTargets(targets);
            return;
        }
        if (this.forgetTargets()) return;
        const camera = renderCameraEntity(this.world, this._cameraQuery);
        if (camera === undefined) return;
        const scale = this.scaleOf(this.hostPresenter());
        if (this._hostSizing.fits(camera, scale)) return;
        this._hostSizing.apply(camera, scale);
        this.refreshSize();
    }

    override onEnable(): void {
        this._hostSizing.stale = true;
        for (const sizing of this._targetSizings.values()) sizing.stale = true;
    }

    public refreshSize(): void {
        const presenter = this.hostPresenter();
        const size = this.sizeOf(presenter, this.scaleOf(presenter));
        const camera = renderCameraComponents(this.world, this._cameraQuery, SCREEN_SIZE_SPEC);
        if (camera === undefined || (this.retriesEmptySizes && isEmpty(size))) {
            this._hostSizing.stale = true;
            return;
        }
        writeScreenSize(camera.screenSize, size);
        coverScreenEdges(this.world, presenter.safeArea?.() ?? NO_COVERED_SCREEN_EDGES);
    }

    private sizeTargets(targets: readonly PresentedRenderTarget<P>[]): void {
        this.forgetRemovedTargets(targets);
        for (const target of targets) {
            const {presenter} = target;
            const sizing = this.targetSizing(target);
            const camera = renderTargetCamera(target.camera, this._cameraQuery);
            const scale = this.scaleOf(presenter);
            if (camera === undefined || sizing.fits(camera, scale)) continue;
            const size = this.sizeOf(presenter, scale);
            const screenSize = cameraComponentsOf(this.world, camera, SCREEN_SIZE_SPEC)?.screenSize;
            if (isEmpty(size) || screenSize === undefined) {
                if (this.retriesEmptySizes) sizing.stale = true;
                continue;
            }
            sizing.apply(camera, scale);
            writeScreenSize(screenSize, size);
        }
    }

    private targetSizing(target: PresentedRenderTarget<P>): CameraSizing {
        let sizing = this._targetSizings.get(target);
        if (sizing === undefined) this._targetSizings.set(target, sizing = new CameraSizing().follow(target.presenter));
        return sizing;
    }

    private forgetRemovedTargets(targets: readonly PresentedRenderTarget<P>[]): void {
        for (const [target, sizing] of this._targetSizings) {
            if (targets.includes(target)) continue;
            sizing.unfollow();
            this._targetSizings.delete(target);
        }
    }

    private forgetTargets(): boolean {
        if (this._targetSizings.size === 0) return false;
        for (const sizing of this._targetSizings.values()) sizing.unfollow();
        this._targetSizings.clear();
        this._hostSizing.stale = true;
        return true;
    }
}
