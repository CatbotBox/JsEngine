import type {SpritePixelSource} from "../../pixels/2d/spritePixelRasterizer";
import {RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import {asGpuBufferSource, GPU_TEXTURE_USAGE} from "../gpuTypes";
import type {GpuTextureDevice} from "../gpuTypes";

export const SPRITE_ATLAS_FORMAT: GPUTextureFormat = "rgba8unorm";
export const SPRITE_ATLAS_PAGE_PX = 2048;
export const SHARED_PAGE_LABEL = "sprite atlas page";
export const OWN_PAGE_LABEL = "sprite image page";
export const REBUILD_BELOW_LIVE_AREA_FRACTION = 0.5;
export const MAX_SHELF_HEIGHT_PER_IMAGE_HEIGHT = 2;
const PAGE_ORIGIN_PX = 0;
const EMPTY = 0;

export type GpuSpritePageBindGroupFactory = (view: GPUTextureView) => GPUBindGroup;

const SHARED = true;
const OWN = false;

interface Shelf {
    readonly topPx: number;
    readonly heightPx: number;
    usedWidthPx: number;
}

export class GpuSpriteAtlasEntry {
    public page!: GpuSpriteAtlasPage;
    public xPx = PAGE_ORIGIN_PX;
    public yPx = PAGE_ORIGIN_PX;

    public constructor(public readonly image: SpritePixelSource, public lastUsedFrame: number) {
    }

    public get widthPx(): number {
        return this.image.sizeX;
    }

    public get heightPx(): number {
        return this.image.sizeY;
    }

    public get areaPx(): number {
        return this.image.sizeX * this.image.sizeY;
    }
}

export class GpuSpriteAtlasPage {
    public readonly view: GPUTextureView;
    public readonly bindGroup: GPUBindGroup;
    private readonly shelves: Shelf[] = [];
    private nextShelfTopPx = PAGE_ORIGIN_PX;
    private _liveImages = EMPTY;
    private _liveAreaPx = EMPTY;
    private _allocatedAreaPx = EMPTY;

    public constructor(
        public readonly texture: GPUTexture,
        public readonly widthPx: number,
        public readonly heightPx: number,
        public readonly shared: boolean,
        bindGroupOf: GpuSpritePageBindGroupFactory,
    ) {
        this.view = texture.createView();
        this.bindGroup = bindGroupOf(this.view);
    }

    public get liveImages(): number {
        return this._liveImages;
    }

    public get liveAreaPx(): number {
        return this._liveAreaPx;
    }

    public get allocatedAreaPx(): number {
        return this._allocatedAreaPx;
    }

    public allocate(entry: GpuSpriteAtlasEntry): boolean {
        const widthPx = entry.widthPx, heightPx = entry.heightPx;
        if (widthPx > this.widthPx) return false;
        const opensShelf = this.nextShelfTopPx + heightPx <= this.heightPx;
        const fitting = this.bestFittingShelf(widthPx, heightPx);
        const shelf = fitting !== undefined && (!opensShelf || fitting.heightPx <= heightPx * MAX_SHELF_HEIGHT_PER_IMAGE_HEIGHT)
            ? fitting
            : opensShelf ? this.openShelf(heightPx) : undefined;
        if (shelf === undefined) return false;
        entry.page = this;
        entry.xPx = shelf.usedWidthPx;
        entry.yPx = shelf.topPx;
        shelf.usedWidthPx += widthPx;
        this._liveImages++;
        this._liveAreaPx += entry.areaPx;
        this._allocatedAreaPx += entry.areaPx;
        return true;
    }

    public release(entry: GpuSpriteAtlasEntry): void {
        this._liveImages--;
        this._liveAreaPx -= entry.areaPx;
    }

    private openShelf(heightPx: number): Shelf {
        const shelf: Shelf = {topPx: this.nextShelfTopPx, heightPx, usedWidthPx: PAGE_ORIGIN_PX};
        this.shelves.push(shelf);
        this.nextShelfTopPx += heightPx;
        return shelf;
    }

    private bestFittingShelf(widthPx: number, heightPx: number): Shelf | undefined {
        let best: Shelf | undefined;
        for (const shelf of this.shelves) {
            if (shelf.heightPx < heightPx || this.widthPx - shelf.usedWidthPx < widthPx) continue;
            if (best === undefined || shelf.heightPx < best.heightPx) best = shelf;
        }
        return best;
    }
}

export class GpuSpriteAtlas {
    private readonly entries = new Map<SpritePixelSource, GpuSpriteAtlasEntry>();
    private readonly _pages: GpuSpriteAtlasPage[] = [];
    private _rebuilds = 0;

    public constructor(
        private readonly device: GpuTextureDevice,
        private readonly bindGroupOf: GpuSpritePageBindGroupFactory,
        private readonly pageSidePx: number = SPRITE_ATLAS_PAGE_PX,
    ) {
    }

    public get pages(): readonly GpuSpriteAtlasPage[] {
        return this._pages;
    }

    public get imageCount(): number {
        return this.entries.size;
    }

    public get rebuilds(): number {
        return this._rebuilds;
    }

    public ensure(image: SpritePixelSource, frame: number): GpuSpriteAtlasEntry {
        let entry = this.entries.get(image);
        if (entry === undefined) {
            entry = new GpuSpriteAtlasEntry(image, frame);
            this.place(entry);
            this.entries.set(image, entry);
        }
        entry.lastUsedFrame = frame;
        return entry;
    }

    public evictUnused(frame: number, maxUnusedFrames: number): void {
        for (const [image, entry] of this.entries) {
            if (frame - entry.lastUsedFrame <= maxUnusedFrames) continue;
            this.entries.delete(image);
            const page = entry.page;
            page.release(entry);
            if (page.liveImages === EMPTY) this.destroyPage(page);
        }
    }

    public dispose(): void {
        for (const page of this._pages) page.texture.destroy();
        this._pages.length = 0;
        this.entries.clear();
    }

    private place(entry: GpuSpriteAtlasEntry): void {
        if (entry.widthPx > this.pageSidePx || entry.heightPx > this.pageSidePx) {
            this.newPage(entry.widthPx, entry.heightPx, OWN).allocate(entry);
        } else if (!this.placeOnSharedPage(entry)) {
            if (this.sharedLiveAreaPx() < this.sharedAllocatedAreaPx() * REBUILD_BELOW_LIVE_AREA_FRACTION) this.rebuildSharedPages();
            if (!this.placeOnSharedPage(entry)) this.newPage(this.pageSidePx, this.pageSidePx, SHARED).allocate(entry);
        }
        this.upload(entry);
    }

    private placeOnSharedPage(entry: GpuSpriteAtlasEntry): boolean {
        for (const page of this._pages) {
            if (page.shared && page.allocate(entry)) return true;
        }
        return false;
    }

    private rebuildSharedPages(): void {
        const live: GpuSpriteAtlasEntry[] = [];
        for (const entry of this.entries.values()) if (entry.page.shared) live.push(entry);
        for (const page of this._pages.filter(page => page.shared)) this.destroyPage(page);
        live.sort((a, b) => b.heightPx - a.heightPx);
        for (const entry of live) {
            if (!this.placeOnSharedPage(entry)) this.newPage(this.pageSidePx, this.pageSidePx, SHARED).allocate(entry);
            this.upload(entry);
        }
        this._rebuilds++;
    }

    private sharedLiveAreaPx(): number {
        let area = EMPTY;
        for (const page of this._pages) if (page.shared) area += page.liveAreaPx;
        return area;
    }

    private sharedAllocatedAreaPx(): number {
        let area = EMPTY;
        for (const page of this._pages) if (page.shared) area += page.allocatedAreaPx;
        return area;
    }

    private newPage(widthPx: number, heightPx: number, shared: boolean): GpuSpriteAtlasPage {
        const texture = this.device.createTexture({
            label: shared ? SHARED_PAGE_LABEL : OWN_PAGE_LABEL,
            size: {width: widthPx, height: heightPx},
            format: SPRITE_ATLAS_FORMAT,
            usage: GPU_TEXTURE_USAGE.TEXTURE_BINDING | GPU_TEXTURE_USAGE.COPY_DST,
        });
        const page = new GpuSpriteAtlasPage(texture, widthPx, heightPx, shared, this.bindGroupOf);
        this._pages.push(page);
        return page;
    }

    private destroyPage(page: GpuSpriteAtlasPage): void {
        page.texture.destroy();
        this._pages.splice(this._pages.indexOf(page), 1);
    }

    private upload(entry: GpuSpriteAtlasEntry): void {
        const {sizeX, sizeY, rgba} = entry.image;
        if (sizeX === EMPTY || sizeY === EMPTY) return;
        this.device.queue.writeTexture(
            {texture: entry.page.texture, origin: {x: entry.xPx, y: entry.yPx}},
            asGpuBufferSource(rgba),
            {bytesPerRow: sizeX * RGBA_BYTES_PER_PIXEL, rowsPerImage: sizeY},
            {width: sizeX, height: sizeY},
        );
    }
}
