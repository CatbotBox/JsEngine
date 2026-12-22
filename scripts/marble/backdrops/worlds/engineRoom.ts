import {brighter, Color, paint} from "../color";
import {Light} from "../light";
import {fractalNoise, smoothstep} from "../noise";
import {World} from "../world";
import {engineRoomProps, LAMPS} from "./engineRoomProps";

const AMBER = paint(0xff9a38);
const COLD = paint(0x86dcec);
const STEAM = {base: 0.002, wisps: 0.024, from: 0.52, to: 0.8, across: 0.11, up: 0.16, shiftX: 3, shiftZ: 8};
const STEAM_OCTAVES = 3;
const LAMP_POWER = 40;
const HIGH_LIGHT_POWER = 2600;
const SHAFT_LOW: Color = brighter(paint(0x16353c), 0.6);
const SHAFT_HIGH: Color = brighter(paint(0x3f8d98), 1.4);

const lights: readonly Light[] = [
    {x: 16, y: 30, z: -26, radius: 5, power: brighter(COLD, HIGH_LIGHT_POWER), beamOrNull: null},
    ...LAMPS.map(({x, y, z}): Light => ({x, y: y + 0.3, z, radius: 0.5, power: brighter(AMBER, LAMP_POWER), beamOrNull: null})),
];

export function engineRoom(): World {
    return {
        props: engineRoomProps(),
        lights,
        sky: (_x, y) => y > 0 ? SHAFT_HIGH : SHAFT_LOW,
        mediumOrNull: {
            bottomY: -9, topY: 5, steps: 10, shadowSteps: 0, shadowStepUnits: 1,
            scatter: paint(0xc8e8ec), bottomAmbient: brighter(paint(0x2c6670), 0.7), topAmbient: brighter(paint(0x4b97a2), 0.6),
            density: (x, y, z) => STEAM.base + STEAM.wisps
                * smoothstep(STEAM.from, STEAM.to, fractalNoise(x * STEAM.across + STEAM.shiftX, y * STEAM.up, z * STEAM.across + STEAM.shiftZ, STEAM_OCTAVES)),
        },
        lens: {distance: 26, focusDistance: 17.5, apertureRadius: 0.58},
        grade: {key: paint(0x2c6670), keyShare: 0.25, saturation: 1.15, meanLuma: 56, centerShade: 0.3, bloomShare: 0.14},
    };
}
