import {createSystems, World} from "../../../engine/core";
import type {Entity, EntityManager, System, SystemCtor} from "../../../engine/core";
import {Camera} from "../../../engine/rendering/camera";
import type {RenderPassCtor} from "../../../engine/rendering/renderPasses";
import {MemoryPlatform} from "../../../engine/testing/memoryPlatform";
import {LocalPosition, LocalToWorld} from "../../../engine/translation";
import {MemoryPixelPresenter} from "../memoryPixelPresenter";
import type {PixelFrame} from "../pixelFrame";
import {PixelFramebuffer} from "../pixelFramebuffer";
import type {PixelPresenterSize} from "../pixelPresenter";
import {installPixelsBackend} from "../pixelsBackend";
import {PIXELS_UI_PASSES} from "../uiPixelPassSystem";

const SETTLE_STEPS = 3;

export interface PixelSceneOptions {
    readonly size?: PixelPresenterSize;
    readonly systems?: readonly SystemCtor<System>[];
    readonly passes?: readonly RenderPassCtor[];
    readonly overlaysScene?: boolean;
}

const DEFAULT_SIZE: PixelPresenterSize = {widthPx: 240, heightPx: 160};

export class PixelScene {
    public readonly world = new World({platform: new MemoryPlatform()});
    public readonly entityManager: EntityManager = this.world.entityManager;
    public readonly camera: Entity;
    public readonly presenter: MemoryPixelPresenter;

    public constructor({size = DEFAULT_SIZE, systems = [], passes = PIXELS_UI_PASSES, overlaysScene = false}: PixelSceneOptions = {}) {
        this.presenter = Object.assign(new MemoryPixelPresenter(size), {overlaysScene});
        installPixelsBackend(this.world, this.presenter, passes);
        createSystems(this.world, systems);
        this.camera = this.entityManager.createEntity("camera", [new Camera(), new LocalPosition(), new LocalToWorld()]);
    }

    public get framebuffer(): PixelFramebuffer {
        return this.world.resources.get(PixelFramebuffer);
    }

    public frame(): PixelFrame {
        return this.presenter.lastFrame!;
    }

    public settle(): PixelFrame {
        for (let step = 0; step < SETTLE_STEPS; step++) this.world.step();
        return this.frame();
    }
}
