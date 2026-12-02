import type {SpriteImage} from "../rendering/2d/spriteImage";
import {spriteImageRegion} from "../rendering/2d/spriteImageTransforms";
import type {
    SpriteAnimationFramesSource,
    SpriteImageListSource,
    SpriteSheetRegion,
    SpriteSheetRegionsSource,
    SpriteSheetSource,
} from "./spriteAnimationFile";

export interface FrameSlicer {
    readonly frameCount: number;

    frameAt(index: number): SpriteImage;
}

function sheetSlicer(source: SpriteSheetSource, sheet: SpriteImage, label: string): FrameSlicer {
    const {frameWidth, frameHeight, spacing, margin} = source;
    const columns = Math.floor((sheet.sizeX - 2 * margin + spacing) / (frameWidth + spacing));
    const rows = Math.floor((sheet.sizeY - 2 * margin + spacing) / (frameHeight + spacing));
    if (columns <= 0 || rows <= 0) {
        throw new Error(`${label}: the ${sheet.sizeX}x${sheet.sizeY} sheet "${source.sheet}" holds no ${frameWidth}x${frameHeight} frame with margin ${margin} and spacing ${spacing}`);
    }
    return {
        frameCount: columns * rows,
        frameAt: index => spriteImageRegion(
            sheet,
            margin + (index % columns) * (frameWidth + spacing),
            margin + Math.floor(index / columns) * (frameHeight + spacing),
            frameWidth,
            frameHeight,
        ),
    };
}

function isRegionInsideSheet(region: SpriteSheetRegion, sheet: SpriteImage): boolean {
    return region.x + region.width <= sheet.sizeX && region.y + region.height <= sheet.sizeY;
}

function regionsSlicer(source: SpriteSheetRegionsSource, sheet: SpriteImage, label: string): FrameSlicer {
    const regions = source.regions;
    regions.forEach((region, index) => {
        if (!isRegionInsideSheet(region, sheet)) {
            const {x, y, width, height} = region;
            throw new Error(`${label}: region ${index} (x ${x}, y ${y}, ${width}x${height}) lies outside the ${sheet.sizeX}x${sheet.sizeY} sheet "${source.sheet}"`);
        }
    });
    return {
        frameCount: regions.length,
        frameAt: index => {
            const {x, y, width, height} = regions[index];
            return spriteImageRegion(sheet, x, y, width, height);
        },
    };
}

function imageListSlicer(source: SpriteImageListSource, imageAt: (path: string) => SpriteImage): FrameSlicer {
    const images = source.images.map(imageAt);
    return {frameCount: images.length, frameAt: index => images[index]};
}

export function framesSlicer(frames: SpriteAnimationFramesSource, imageAt: (path: string) => SpriteImage, label: string): FrameSlicer {
    if ("regions" in frames) return regionsSlicer(frames, imageAt(frames.sheet), label);
    if ("sheet" in frames) return sheetSlicer(frames, imageAt(frames.sheet), label);
    return imageListSlicer(frames, imageAt);
}
