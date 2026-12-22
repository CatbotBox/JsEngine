import {brighter, paint} from "../color";
import {beamToward, Light} from "../light";
import {mix, smoothstep} from "../noise";
import {Prop} from "../prop";
import {World} from "../world";
import {workshopProps} from "./toyWorkshopProps";

const LAMP = {x: 27, y: 19, z: -9};
const MOON = {x: -34, y: 30, z: -24};
const HORIZON = -0.2;
const DUSK_LOW = paint(0x1b2350);
const DUSK_HIGH = paint(0x3a4a96);

const lights: readonly Light[] = [
    {...LAMP, radius: 1.6, power: brighter(paint(0xffab52), 440), beamOrNull: beamToward(LAMP, 18, 0, 0, 0.96, 0.78)},
    {...MOON, radius: 0.32, power: brighter(paint(0x587cff), 4600), beamOrNull: beamToward(MOON, -18, 0, 0, 0.88, 0.8)},
    {x: -20, y: 40, z: -30, radius: 9, power: brighter(paint(0x5f7dff), 460), beamOrNull: null},
];

export function toyWorkshop(): World {
    const props: Prop[] = workshopProps();
    return {
        props,
        lights,
        sky: (_x, y) => {
            const lift = smoothstep(HORIZON, 1, y);
            return [mix(DUSK_LOW[0], DUSK_HIGH[0], lift), mix(DUSK_LOW[1], DUSK_HIGH[1], lift), mix(DUSK_LOW[2], DUSK_HIGH[2], lift)];
        },
        mediumOrNull: null,
        lens: {distance: 26, focusDistance: 17, apertureRadius: 0.66},
        grade: {key: paint(0x333d6b), keyShare: 0.34, saturation: 1.15, meanLuma: 54, centerShade: 0.3, bloomShare: 0.12},
    };
}
