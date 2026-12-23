export interface SampleSums {
    readonly nearestDepth: Float32Array<ArrayBufferLike>;
    readonly redAndBlue: Int32Array<ArrayBufferLike>;
    readonly greenAndUncovered: Int32Array<ArrayBufferLike>;
}

export interface SubsampleLayers {
    readonly depth: Float32Array<ArrayBufferLike>;
    readonly color: Int32Array<ArrayBufferLike>;
    readonly sums: SampleSums;
    readonly width: number;
    readonly height: number;
    readonly supersampleX: number;
    readonly supersampleY: number;
    readonly rowsPerCell: number;
    readonly rasterWidth: number;
    readonly rasterHeight: number;
    readonly halfBlock: boolean;
}

export interface RasterTarget {
    composite(layers: SubsampleLayers): void;
}

export const RED_SUM_SHIFT = 16;
export const BLUE_SUM_MASK = 0xffff;
export const GREEN_SUM_SHIFT = 8;
export const GREEN_SUM_MASK = 0xfff;
export const UNCOVERED_COUNT_SHIFT = 20;
