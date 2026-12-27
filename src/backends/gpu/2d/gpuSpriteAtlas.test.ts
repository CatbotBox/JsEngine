import {describe, expect, test} from "../../../engine/testing/harness";
import {Color} from "../../../engine/rendering/color";
import {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import {RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import {FakeGpuDevice} from "../testing/fakeGpuDevice";
import type {FakeGpuTexture, FakeGpuTextureView} from "../testing/fakeGpuDevice";
import {GpuSpriteAtlas, OWN_PAGE_LABEL, SHARED_PAGE_LABEL, SPRITE_ATLAS_FORMAT, SPRITE_ATLAS_PAGE_PX} from "./gpuSpriteAtlas";
import type {GpuSpriteAtlasEntry} from "./gpuSpriteAtlas";

const PAGE_PX = 16;
const COLOR = Color.hex("#336699");
const FIRST_FRAME = 1;
const KEEP_FRAMES = 2;
const LATER_FRAME = FIRST_FRAME + KEEP_FRAMES;
const STALE_FRAME = FIRST_FRAME + KEEP_FRAMES + 1;
const HALF_PAGE_PX = PAGE_PX / 2;
const QUARTER_PAGE_PX = PAGE_PX / 4;
const SMALL_PX = 3;
const OVERSIZED_PX = PAGE_PX + 5;

interface AtlasRig {
    readonly device: FakeGpuDevice;
    readonly atlas: GpuSpriteAtlas;
    readonly bindGroupViews: GPUTextureView[];
}

function rig(pagePx: number = PAGE_PX): AtlasRig {
    const device = new FakeGpuDevice();
    const bindGroupViews: GPUTextureView[] = [];
    const atlas = new GpuSpriteAtlas(device, view => {
        bindGroupViews.push(view);
        return {view} as unknown as GPUBindGroup;
    }, pagePx);
    return {device, atlas, bindGroupViews};
}

function solid(width: number, height: number): SpriteImage {
    return SpriteImage.solid(width, height, COLOR);
}

function rectOf(entry: GpuSpriteAtlasEntry): [number, number, number, number] {
    return [entry.xPx, entry.yPx, entry.xPx + entry.widthPx, entry.yPx + entry.heightPx];
}

function overlaps(a: GpuSpriteAtlasEntry, b: GpuSpriteAtlasEntry): boolean {
    if (a.page !== b.page) return false;
    const [ax0, ay0, ax1, ay1] = rectOf(a), [bx0, by0, bx1, by1] = rectOf(b);
    return ax0 < bx1 && bx0 < ax1 && ay0 < by1 && by0 < ay1;
}

function inside(entry: GpuSpriteAtlasEntry): boolean {
    const [x0, y0, x1, y1] = rectOf(entry);
    return x0 >= 0 && y0 >= 0 && x1 <= entry.page.widthPx && y1 <= entry.page.heightPx;
}

function liveTexturesLabelled(device: FakeGpuDevice, label: string): FakeGpuTexture[] {
    return device.liveTextures().filter(texture => texture.descriptor.label === label);
}

describe("GpuSpriteAtlas", () => {
    test("pages are rgba8unorm textures 2048 px square by default", () => {
        const {device, atlas} = rig(SPRITE_ATLAS_PAGE_PX);
        atlas.ensure(solid(SMALL_PX, SMALL_PX), FIRST_FRAME);
        const [page] = device.liveTextures();
        expect([page.descriptor.format, page.descriptor.size, page.descriptor.label]).toEqual([
            SPRITE_ATLAS_FORMAT, {width: SPRITE_ATLAS_PAGE_PX, height: SPRITE_ATLAS_PAGE_PX}, SHARED_PAGE_LABEL,
        ]);
    });

    test("uploads an image once, at its place on the page, and hands back the same entry for the same image", () => {
        const {device, atlas, bindGroupViews} = rig();
        const image = solid(SMALL_PX, SMALL_PX + 1);
        const entry = atlas.ensure(image, FIRST_FRAME);
        expect(atlas.ensure(image, LATER_FRAME)).toBe(entry);
        expect(device.queue.textureWrites.length).toBe(1);
        const [write] = device.queue.textureWrites;
        expect(write.texture).toBe(device.textures[0]);
        expect([write.destination.origin, write.size, write.layout.bytesPerRow]).toEqual([
            {x: entry.xPx, y: entry.yPx}, {width: SMALL_PX, height: SMALL_PX + 1}, SMALL_PX * RGBA_BYTES_PER_PIXEL,
        ]);
        expect([...write.data as Uint8Array]).toEqual([...image.rgba]);
        expect((bindGroupViews[0] as unknown as FakeGpuTextureView).texture).toBe(device.textures[0]);
        expect(entry.page.bindGroup).toEqual({view: bindGroupViews[0]} as unknown as GPUBindGroup);
        expect(entry.lastUsedFrame).toBe(LATER_FRAME);
    });

    test("packs images on shelves without overlap, within the page, sharing one page while they fit", () => {
        const {device, atlas} = rig();
        const entries = [
            solid(QUARTER_PAGE_PX, QUARTER_PAGE_PX), solid(QUARTER_PAGE_PX, SMALL_PX), solid(HALF_PAGE_PX, QUARTER_PAGE_PX),
            solid(SMALL_PX, SMALL_PX), solid(HALF_PAGE_PX, HALF_PAGE_PX), solid(QUARTER_PAGE_PX, QUARTER_PAGE_PX),
        ].map(image => atlas.ensure(image, FIRST_FRAME));
        expect(atlas.pages.length).toBe(1);
        expect(device.liveTextures().length).toBe(1);
        expect(entries.every(inside)).toBe(true);
        for (const a of entries) for (const b of entries) if (a !== b) expect(overlaps(a, b)).toBe(false);
    });

    test("opens another page when the first is full", () => {
        const {atlas} = rig();
        const entries = Array.from({length: 5}, () => atlas.ensure(solid(HALF_PAGE_PX, HALF_PAGE_PX), FIRST_FRAME));
        expect(atlas.pages.length).toBe(2);
        expect(entries.slice(0, 4).every(entry => entry.page === atlas.pages[0])).toBe(true);
        expect(entries[4].page).toBe(atlas.pages[1]);
    });

    test("an image larger than a page gets a page of its own sized to it", () => {
        const {device, atlas} = rig();
        const small = atlas.ensure(solid(SMALL_PX, SMALL_PX), FIRST_FRAME);
        const big = atlas.ensure(solid(OVERSIZED_PX, SMALL_PX), FIRST_FRAME);
        expect(big.page).not.toBe(small.page);
        expect([big.xPx, big.yPx, big.page.widthPx, big.page.heightPx]).toEqual([0, 0, OVERSIZED_PX, SMALL_PX]);
        expect(liveTexturesLabelled(device, OWN_PAGE_LABEL).map(texture => texture.descriptor.size)).toEqual([{width: OVERSIZED_PX, height: SMALL_PX}]);
        expect(atlas.ensure(solid(SMALL_PX, SMALL_PX), FIRST_FRAME).page).toBe(small.page);
    });

    test("evicts images unused for longer than the limit and destroys pages left empty", () => {
        const {device, atlas} = rig();
        const kept = solid(SMALL_PX, SMALL_PX);
        atlas.ensure(kept, FIRST_FRAME);
        atlas.ensure(solid(SMALL_PX, SMALL_PX), FIRST_FRAME);
        const big = atlas.ensure(solid(OVERSIZED_PX, OVERSIZED_PX), FIRST_FRAME);
        atlas.ensure(kept, STALE_FRAME);
        atlas.evictUnused(LATER_FRAME, KEEP_FRAMES);
        expect([atlas.imageCount, device.liveTextures().length]).toEqual([3, 2]);
        atlas.evictUnused(STALE_FRAME, KEEP_FRAMES);
        expect(atlas.imageCount).toBe(1);
        expect((big.page.texture as unknown as FakeGpuTexture).destroyed).toBe(true);
        expect(device.liveTextures().map(texture => texture.descriptor.label)).toEqual([SHARED_PAGE_LABEL]);
        atlas.evictUnused(STALE_FRAME + KEEP_FRAMES + 1, KEEP_FRAMES);
        expect([atlas.imageCount, atlas.pages.length, device.liveTextures().length]).toEqual([0, 0, 0]);
    });

    test("an evicted image is uploaded again when it comes back", () => {
        const {device, atlas} = rig();
        const image = solid(SMALL_PX, SMALL_PX);
        atlas.ensure(image, FIRST_FRAME);
        atlas.evictUnused(STALE_FRAME, KEEP_FRAMES);
        atlas.ensure(image, STALE_FRAME);
        expect(device.queue.textureWrites.length).toBe(2);
        expect(device.queue.textureWrites[1].texture.destroyed).toBe(false);
    });

    test("rebuilds the shared pages from live images when an image does not fit and most allocated area is dead", () => {
        const {device, atlas} = rig();
        const live = atlas.ensure(solid(HALF_PAGE_PX, HALF_PAGE_PX), FIRST_FRAME);
        for (let i = 0; i < 3; i++) atlas.ensure(solid(HALF_PAGE_PX, HALF_PAGE_PX), FIRST_FRAME);
        atlas.ensure(live.image, STALE_FRAME);
        atlas.evictUnused(STALE_FRAME, KEEP_FRAMES);
        const oldPage = live.page;
        expect([atlas.pages.length, atlas.rebuilds]).toEqual([1, 0]);
        const writesBefore = device.queue.textureWrites.length;
        const fresh = atlas.ensure(solid(PAGE_PX, HALF_PAGE_PX), STALE_FRAME);
        expect(atlas.rebuilds).toBe(1);
        expect((oldPage.texture as unknown as FakeGpuTexture).destroyed).toBe(true);
        expect([atlas.pages.length, live.page, fresh.page]).toEqual([1, atlas.pages[0], atlas.pages[0]]);
        expect(overlaps(live, fresh)).toBe(false);
        expect([inside(live), inside(fresh)]).toEqual([true, true]);
        const rewrites = device.queue.textureWrites.slice(writesBefore);
        expect(rewrites.map(write => write.texture)).toEqual([atlas.pages[0].texture, atlas.pages[0].texture].map(texture => texture as unknown as FakeGpuTexture));
        expect(rewrites[0].destination.origin).toEqual({x: live.xPx, y: live.yPx});
    });

    test("opens a new page instead of rebuilding while most allocated area is live", () => {
        const {atlas} = rig();
        const entries = Array.from({length: 4}, () => atlas.ensure(solid(HALF_PAGE_PX, HALF_PAGE_PX), FIRST_FRAME));
        entries.slice(1).forEach(entry => atlas.ensure(entry.image, STALE_FRAME));
        atlas.evictUnused(STALE_FRAME, KEEP_FRAMES);
        atlas.ensure(solid(PAGE_PX, HALF_PAGE_PX), STALE_FRAME);
        expect([atlas.rebuilds, atlas.pages.length]).toEqual([0, 2]);
    });

    test("dispose destroys every page", () => {
        const {device, atlas} = rig();
        atlas.ensure(solid(SMALL_PX, SMALL_PX), FIRST_FRAME);
        atlas.ensure(solid(OVERSIZED_PX, SMALL_PX), FIRST_FRAME);
        atlas.dispose();
        expect([device.liveTextures().length, atlas.pages.length, atlas.imageCount]).toEqual([0, 0, 0]);
    });
});
