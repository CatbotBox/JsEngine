import {brighter, paint} from "../color";
import {Light} from "../light";
import {fractalNoise, smoothstep} from "../noise";
import {World} from "../world";
import {LAVA_Y, lavaGlowPoints} from "./lavaField";
import {BRAZIERS, emberCitadelProps} from "./emberCitadelProps";

const FIRE = paint(0xff7a2c);
const HAZE = {base: 0.004, wisps: 0.035, from: 0.45, to: 0.8, across: 0.1, up: 0.14, shift: 9, lowY: -9, highY: 3, thinning: 0.7};
const HAZE_OCTAVES = 3;
const BRAZIER_POWER = 7;
const FLOW_POWER = 11;
const FLOW_LIGHT_LIFT = 1.3;
const SMOKE_LOW = brighter(paint(0x5a1a20), 0.5);
const SMOKE_HIGH = brighter(paint(0x8a3a58), 0.5);

const lights: readonly Light[] = [
    {x: 16, y: 60, z: -62, radius: 5, power: brighter(paint(0xb890c8), 9500), beamOrNull: null},
    ...BRAZIERS.map(({x, y, z}): Light => ({x, y: y + 0.4, z, radius: 0.5, power: brighter(FIRE, BRAZIER_POWER), beamOrNull: null})),
    ...lavaGlowPoints().map(({x, z}): Light => ({x, y: LAVA_Y + FLOW_LIGHT_LIFT, z, radius: 0.9, power: brighter(paint(0xff5a20), FLOW_POWER), beamOrNull: null})),
];

export function emberCitadel(): World {
    return {
        props: emberCitadelProps(),
        lights,
        sky: (_x, y) => y > 0 ? SMOKE_HIGH : SMOKE_LOW,
        mediumOrNull: {
            bottomY: -9.5, topY: 3, steps: 10, shadowSteps: 0, shadowStepUnits: 1,
            scatter: paint(0xf0b0a0), bottomAmbient: brighter(paint(0xa82c1c), 0.6), topAmbient: brighter(paint(0x7a2436), 0.4),
            density: (x, y, z) => (HAZE.base + HAZE.wisps * smoothstep(HAZE.from, HAZE.to, fractalNoise(x * HAZE.across + HAZE.shift, y * HAZE.up, z * HAZE.across, HAZE_OCTAVES)))
                * (1 - smoothstep(HAZE.lowY, HAZE.highY, y) * HAZE.thinning),
        },
        lens: {distance: 26, focusDistance: 17.5, apertureRadius: 0.56},
        grade: {key: paint(0x7a2436), keyShare: 0.3, saturation: 1.1, meanLuma: 47, centerShade: 0.35, bloomShare: 0.14},
    };
}
