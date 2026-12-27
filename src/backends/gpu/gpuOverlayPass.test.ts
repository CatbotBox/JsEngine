import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import {RootSystemGroup} from "../../engine/core/rootSystemGroup";
import type {Component, Entity} from "../../engine/core";
import {Color} from "../../engine/rendering/color";
import {Camera} from "../../engine/rendering/camera";
import {TextColor} from "../../engine/rendering/textColor";
import {TextSprite} from "../../engine/rendering/textSprite";
import {Sprite} from "../../engine/rendering/2d/sprite";
import {SpriteImage} from "../../engine/rendering/2d/spriteImage";
import {LocalPosition, LocalToWorld} from "../../engine/translation";
import {UiOffset} from "../../engine/ui/node/uiOffset";
import {UiText} from "../../engine/ui/node/uiText";
import {MemoryPixelPresenter} from "../pixels/memoryPixelPresenter";
import {PixelPresenterResource} from "../pixels/pixelPresenterResource";
import {PixelFramebuffer} from "../pixels/pixelFramebuffer";
import {RGBA_BYTES_PER_PIXEL} from "../pixels/pixelFrame";
import type {PixelFrame} from "../pixels/pixelFrame";
import {PixelRenderSettings} from "../pixels/pixelRenderSettings";
import {TextSpritePixelPassSystem} from "../pixels/textSpritePixelPassSystem";
import {SpritePixelPassSettings} from "../pixels/2d/spritePixelPassSettings";
import {SpritePixelPassSystem} from "../pixels/2d/spritePixelPassSystem";
import {UiPixelPassSystem} from "../pixels/uiPixelPassSystem";
import {BarGlyphCanvas} from "../../engine/testing/barGlyphCanvas";
import {HostGlyphSource} from "../../engine/rendering/text/hostGlyphSource";
import {PixelFontGlyphSource} from "../../engine/rendering/text/pixelFontGlyphSource";
import {installUiFontText} from "../../engine/ui/font/uiFontTextSystem";
import {GpuFrame} from "./gpuFrame";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "./testing/fakeGpuDevice";
import type {FakeGpuTexture, RecordedTextureWrite} from "./testing/fakeGpuDevice";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const SIZE = {widthPx: 320, heightPx: 192};
const RESIZED = {widthPx: 256, heightPx: 160};
const WHOLE_FRAME_BYTES = SIZE.widthPx * SIZE.heightPx * RGBA_BYTES_PER_PIXEL;
const FRAMES_PER_STEP = 2;
const WHITE_RGB = Color.hex("#ffffff"), RED_RGB = Color.hex("#ff0000");
const OTHER_BACKGROUND_RGB = Color.hex("#102030");
const OVERLAY_LABEL = "overlay";
const START = 0;
const END = 1;
const FONT_FAMILY = "Fake Sans";
const FONT_SIZE_ROWS = 0.75;
const NO_BYTES = 0;
const NO_TEXTURES = 0;

interface Origin {
    readonly x?: number;
    readonly y?: number;
}

interface Anchor {
    readonly anchorX: number;
    readonly anchorY: number;
}

const TOP_LEFT: Anchor = {anchorX: START, anchorY: START};
const BOTTOM_RIGHT: Anchor = {anchorX: END, anchorY: END};

interface Extent {
    readonly width: number;
    readonly height: number;
}

class OverlayMirror {
    private readonly copies = new Map<FakeGpuTexture, Uint8Array>();
    private applied = 0;

    public constructor(private readonly device: FakeGpuDevice) {
    }

    public overlayContent(): {readonly texture: FakeGpuTexture, readonly rgba: Uint8Array} {
        const writes = this.device.queue.textureWrites;
        for (; this.applied < writes.length; this.applied++) this.apply(writes[this.applied]);
        const texture = this.device.liveTextures().find(each => each.descriptor.label === OVERLAY_LABEL)!;
        return {texture, rgba: this.copyOf(texture)};
    }

    private copyOf(texture: FakeGpuTexture): Uint8Array {
        let copy = this.copies.get(texture);
        if (copy === undefined) {
            const size = texture.descriptor.size as Extent;
            copy = new Uint8Array(size.width * size.height * RGBA_BYTES_PER_PIXEL);
            this.copies.set(texture, copy);
        }
        return copy;
    }

    private apply(write: RecordedTextureWrite): void {
        const copy = this.copyOf(write.texture);
        const textureWidth = (write.texture.descriptor.size as Extent).width;
        const origin = (write.destination.origin ?? {}) as Origin;
        const size = write.size as Extent;
        const bytes = new Uint8Array(write.data.buffer, write.data.byteOffset, write.data.byteLength);
        const offset = write.layout.offset ?? 0, bytesPerRow = write.layout.bytesPerRow!;
        for (let row = 0; row < size.height; row++) {
            const source = offset + row * bytesPerRow;
            copy.set(bytes.subarray(source, source + size.width * RGBA_BYTES_PER_PIXEL), (((origin.y ?? 0) + row) * textureWidth + (origin.x ?? 0)) * RGBA_BYTES_PER_PIXEL);
        }
    }
}

function text(line: string): TextSprite {
    const sprite = new TextSprite();
    sprite.foreground = TextColor.GREEN;
    sprite.image = [line];
    return sprite;
}

function uiLabel(line: string, anchor: Anchor): Component[] {
    const label = new UiText();
    label.text = line;
    label.foreground = TextColor.GREEN;
    return [label, Object.assign(new UiOffset(), anchor)];
}

function worldText(line: string, x: number, y: number): Component[] {
    return [text(line), new LocalToWorld(), new LocalPosition(x, y, 0)];
}

function sprite(rgb: Color, x: number, y: number): Component[] {
    return [new Sprite(SpriteImage.solid(2, 2, rgb)), new LocalToWorld(), new LocalPosition(x, y, 0)];
}

class OverlayRig {
    public readonly device = new FakeGpuDevice();
    public readonly gpuFrame: GpuFrame;
    public readonly presenter: MemoryPixelPresenter;
    public readonly mirror: OverlayMirror;
    private readonly world = new World({platform: new MemoryPlatform()});
    private readonly root: RootSystemGroup;
    private scene: Entity[] = [];

    public constructor() {
        const canvas = new FakeCanvas();
        this.gpuFrame = new GpuFrame(this.device, new FakeCanvasContext(canvas, FORMAT), canvas, FORMAT);
        this.mirror = new OverlayMirror(this.device);
        const gpuFrame = this.gpuFrame;
        this.presenter = Object.assign(new MemoryPixelPresenter(SIZE), {
            overlaysScene: true,
            present: (frame: PixelFrame) => gpuFrame.finish(frame),
        });
        this.world.resources.insert(new PixelPresenterResource(this.presenter));
        this.root = this.world.getOrCreateSystem(RootSystemGroup);
        const em = this.world.entityManager;
        em.createEntity("camera", [new Camera(), new LocalToWorld(), new LocalPosition()]);
        this.world.resources.insert(new SpritePixelPassSettings());
        this.world.getOrCreateSystem(TextSpritePixelPassSystem);
        this.world.getOrCreateSystem(SpritePixelPassSystem);
        this.world.getOrCreateSystem(UiPixelPassSystem);
    }

    public show(...entities: Component[][]): void {
        const em = this.world.entityManager;
        for (const entity of this.scene) em.destroyEntity(entity);
        this.scene = entities.map(components => em.createEntity(undefined, components));
    }

    public useFontText(): void {
        this.world.resources.insert(new HostGlyphSource(new PixelFontGlyphSource(), new BarGlyphCanvas().create));
        installUiFontText(this.world, {family: FONT_FAMILY, sizeRows: FONT_SIZE_ROWS});
    }

    public setBackground(rgb: Color): void {
        const settings = new PixelRenderSettings();
        settings.backgroundColor = rgb;
        this.world.resources.insert(settings);
    }

    public step(): void {
        this.root.update();
    }

    public framesMatchingTheTexture(): number[] {
        const uploads: number[] = [];
        for (let frame = 0; frame < FRAMES_PER_STEP; frame++) {
            const uploadedBefore = this.gpuFrame.stats.uploadedBytes;
            this.root.update();
            uploads.push(this.gpuFrame.stats.uploadedBytes - uploadedBefore);
            const framebuffer = this.world.resources.get(PixelFramebuffer).toPixelFrame();
            const {texture, rgba} = this.mirror.overlayContent();
            const textureSize = texture.descriptor.size as Extent;
            expect([textureSize.width, textureSize.height]).toEqual([framebuffer.widthPx, framebuffer.heightPx]);
            expect(firstDifference(rgba, framebuffer.rgba)).toBe(-1);
        }
        return uploads;
    }
}

function firstDifference(actual: Uint8Array, expected: Uint8ClampedArray): number {
    if (actual.length !== expected.length) return 0;
    for (let i = 0; i < actual.length; i++) if (actual[i] !== expected[i]) return i;
    return -1;
}

describe("GpuOverlayPass uploads", () => {
    test("the overlay texture always equals the frame while only the drawn and just-cleared tiles are uploaded", () => {
        const rig = new OverlayRig();
        rig.show(worldText("AB", 0, 0), uiLabel("FPS 1", TOP_LEFT), sprite(WHITE_RGB, 4, 1));
        expect(rig.framesMatchingTheTexture()[0]).toBe(WHOLE_FRAME_BYTES);

        rig.show(worldText("AB", 0, 0), uiLabel("FPS 22", TOP_LEFT), sprite(WHITE_RGB, -6, 2));
        for (const upload of rig.framesMatchingTheTexture()) {
            expect(upload).toBeGreaterThan(0);
            expect(upload).toBeLessThan(WHOLE_FRAME_BYTES);
        }

        rig.show(worldText("AB", 0, 0), uiLabel("FPS 22", TOP_LEFT), uiLabel("Z", BOTTOM_RIGHT), sprite(RED_RGB, 6, -2));
        rig.framesMatchingTheTexture();

        rig.show(uiLabel("FPS 3", TOP_LEFT));
        rig.framesMatchingTheTexture();
        const [unchangedUpload] = rig.framesMatchingTheTexture();
        expect(unchangedUpload).toBeLessThan(WHOLE_FRAME_BYTES / 4);

        rig.show();
        const [clearedUpload, emptyUpload] = rig.framesMatchingTheTexture();
        expect(clearedUpload).toBeGreaterThan(0);
        expect(emptyUpload).toBe(0);
    });

    test("frames that draw nothing upload nothing and create no texture, and the first frame that draws uploads whole", () => {
        const rig = new OverlayRig();
        rig.step();
        rig.step();
        expect([rig.gpuFrame.stats.uploadedBytes, rig.device.textures.filter(texture => texture.descriptor.label === OVERLAY_LABEL).length]).toEqual([NO_BYTES, NO_TEXTURES]);
        rig.show(uiLabel("HUD", TOP_LEFT));
        expect(rig.framesMatchingTheTexture()[0]).toBe(WHOLE_FRAME_BYTES);
    });

    test("once nothing is drawn, the drawn tiles are cleared in the texture once, and a new size or background is not uploaded until something is drawn", () => {
        const rig = new OverlayRig();
        rig.show(uiLabel("HUD", TOP_LEFT));
        rig.framesMatchingTheTexture();
        rig.show();
        const [clearedUpload, emptyUpload] = rig.framesMatchingTheTexture();
        expect([clearedUpload > NO_BYTES && clearedUpload < WHOLE_FRAME_BYTES, emptyUpload]).toEqual([true, NO_BYTES]);
        const uploadedBefore = rig.gpuFrame.stats.uploadedBytes;
        rig.setBackground(OTHER_BACKGROUND_RGB);
        rig.step();
        rig.presenter.resize(RESIZED.widthPx, RESIZED.heightPx);
        rig.step();
        expect(rig.gpuFrame.stats.uploadedBytes).toBe(uploadedBefore);
        rig.show(uiLabel("HUD", BOTTOM_RIGHT));
        expect(rig.framesMatchingTheTexture()[0]).toBe(RESIZED.widthPx * RESIZED.heightPx * RGBA_BYTES_PER_PIXEL);
    });

    test("font text marks what it draws, so the overlay never keeps a stale glyph", () => {
        const rig = new OverlayRig();
        rig.useFontText();
        rig.show(uiLabel("FPS 1000", TOP_LEFT), uiLabel("Z", BOTTOM_RIGHT));
        rig.framesMatchingTheTexture();
        rig.show(uiLabel("FPS 7", TOP_LEFT));
        for (const upload of rig.framesMatchingTheTexture()) expect(upload).toBeLessThan(WHOLE_FRAME_BYTES);
        rig.show();
        rig.framesMatchingTheTexture();
    });

    test("a new background or size uploads the whole frame again", () => {
        const rig = new OverlayRig();
        rig.show(uiLabel("HUD", TOP_LEFT));
        rig.framesMatchingTheTexture();
        rig.setBackground(OTHER_BACKGROUND_RGB);
        expect(rig.framesMatchingTheTexture()[0]).toBe(WHOLE_FRAME_BYTES);
        rig.presenter.resize(RESIZED.widthPx, RESIZED.heightPx);
        expect(rig.framesMatchingTheTexture()[0]).toBe(RESIZED.widthPx * RESIZED.heightPx * RGBA_BYTES_PER_PIXEL);
        rig.show(uiLabel("HUD", BOTTOM_RIGHT), sprite(WHITE_RGB, 3, 1));
        rig.framesMatchingTheTexture();
    });

    test("a frame without drawn tiles is uploaded whole, and the next tracked frame too", () => {
        const rig = new OverlayRig();
        const untracked: PixelFrame = {widthPx: SIZE.widthPx, heightPx: SIZE.heightPx, rgba: new Uint8ClampedArray(WHOLE_FRAME_BYTES), pixelsPerScreenUnitX: 8, pixelsPerScreenUnitY: 16};
        rig.show(uiLabel("HUD", TOP_LEFT));
        rig.framesMatchingTheTexture();
        const before = rig.gpuFrame.stats.uploadedBytes;
        rig.gpuFrame.finish(untracked);
        expect(rig.gpuFrame.stats.uploadedBytes - before).toBe(WHOLE_FRAME_BYTES);
        expect(rig.framesMatchingTheTexture()[0]).toBe(WHOLE_FRAME_BYTES);
    });
});
