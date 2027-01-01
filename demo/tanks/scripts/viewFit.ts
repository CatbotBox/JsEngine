import type {TanksConfig} from "../generated/resources";

const MIN_PIXELS_PER_UNIT = 1;
const NO_PIXELS = 0;

export function pixelsPerUnitFittingView(config: TanksConfig, widthPx: number, heightPx: number): number | undefined {
    if (widthPx <= NO_PIXELS || heightPx <= NO_PIXELS) return undefined;
    return Math.max(MIN_PIXELS_PER_UNIT, Math.floor(Math.min(widthPx / config.viewWidthUnits, heightPx / config.viewHeightUnits)));
}
