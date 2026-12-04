import {Resource} from "../core";

export const ONE_DEVICE_PIXEL_PER_CSS_PIXEL = 1;

export class DevicePixelRatio extends Resource {
    public ratio = ONE_DEVICE_PIXEL_PER_CSS_PIXEL;
}

export function isDevicePixelRatio(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value > 0;
}
