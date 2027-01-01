import {lerpPackedRgb} from "@jsengine/engine/animation";
import {DaylightSurface} from "../components";
import {Color} from "@jsengine/engine/rendering";
import type {DaylightHour} from "../../generated/resources";

const LIT = 1;
const LAMP_RGB = Color.hex("#ffffff");

export interface SurfaceLight {
    readonly tint: Color;
    readonly opacity: number;
}

function between(from: number, to: number, share: number): number {
    return from + (to - from) * share;
}

export function lightOn(surface: DaylightSurface, hours: readonly DaylightHour[], dayShare: number): SurfaceLight {
    const next = Math.max(1, hours.findIndex(hour => hour.dayShare >= dayShare)), from = hours[next - 1], to = hours[next];
    const share = (dayShare - from.dayShare) / (to.dayShare - from.dayShare);
    if (surface === DaylightSurface.Room) return {tint: lerpPackedRgb(from.roomTint, to.roomTint, share), opacity: LIT};
    if (surface === DaylightSurface.Sky) return {tint: lerpPackedRgb(from.skyTint, to.skyTint, share), opacity: LIT};
    if (surface === DaylightSurface.Light) return {tint: lerpPackedRgb(from.lightTint, to.lightTint, share), opacity: between(from.lightOpacity, to.lightOpacity, share)};
    return {tint: LAMP_RGB, opacity: between(from.lampOpacity, to.lampOpacity, share)};
}
