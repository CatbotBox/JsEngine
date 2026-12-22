import {Color, paint} from "../color";
import {hexagonDistance, length2, Shape, shape} from "../shapes";
import {BRUSHED_METAL, LACQUER, Material, MATTE, SATIN} from "../surface";

export const PENCIL_RADIUS = 0.42;
const TIP_LENGTH = 1.5;
const LEAD_LENGTH = 0.42;
const ERASER_LENGTH = 0.6;
const FERRULE_LENGTH = 0.8;
const BARE_WOOD = paint(0xd9a86c);
const LEAD = paint(0x24242c);
const ERASER = paint(0xd6707c);
const FERRULE = paint(0xc9b070);
const CORNER_REACH = 1.16;
const BLUNT_TIP = 0.06;
const SCALLOP_DEPTH = 0.16;
const PENCIL_SIDES = 6;
const TIP_STEP = 0.85;

export function pencil(halfLength: number): Shape {
    return shape(halfLength, PENCIL_RADIUS * CORNER_REACH, PENCIL_RADIUS * CORNER_REACH, (x, y, z) => {
        const taper = Math.min(1, Math.max(0, (halfLength - x) / TIP_LENGTH));
        const isBody = x < halfLength - TIP_LENGTH && x > -halfLength + ERASER_LENGTH + FERRULE_LENGTH;
        const radial = isBody ? hexagonDistance(y, z, PENCIL_RADIUS) : length2(y, z) - PENCIL_RADIUS * (BLUNT_TIP + (1 - BLUNT_TIP) * taper);
        return Math.max(radial, Math.abs(x) - halfLength);
    }, TIP_STEP);
}

export function pencilPaint(halfLength: number, color: Color): Material {
    return surface => {
        const fromTip = halfLength - surface.x, fromEnd = halfLength + surface.x;
        const scallop = SCALLOP_DEPTH * Math.cos(PENCIL_SIDES * Math.atan2(surface.y, surface.z));
        surface.setFinish(SATIN);
        if (fromTip < LEAD_LENGTH) surface.setColor(LEAD);
        else if (fromTip < TIP_LENGTH + scallop) surface.setColor(BARE_WOOD);
        else if (fromEnd < ERASER_LENGTH) {
            surface.setColor(ERASER);
            surface.setFinish(MATTE);
        } else if (fromEnd < ERASER_LENGTH + FERRULE_LENGTH) {
            surface.setColor(FERRULE);
            surface.setFinish(BRUSHED_METAL);
        } else {
            surface.setColor(color);
            surface.setFinish(LACQUER);
        }
    };
}
