const QUIET = 0;
const ONE = 1;

interface AirSpec {
    readonly image: string;
    readonly perSecond: number;
    readonly lifetimeMs: readonly [min: number, max: number];
    readonly boxUnits: readonly [width: number, height: number];
    readonly drift: readonly [minX: number, minY: number, maxX: number, maxY: number];
    readonly scale: readonly [min: number, max: number];
    readonly grows?: boolean;
    readonly opacity: number;
    readonly colors: readonly string[];
    readonly most: number;
}

const AIRS: Readonly<Record<string, AirSpec>> = {
    smoke: {image: "smokePuff", perSecond: 1.6, lifetimeMs: [3200, 4600], boxUnits: [1, 0.5], drift: [0.8, -3.4, 2.2, -2.2], scale: [1.1, 1.7], grows: true, opacity: 0.62, colors: ["#8d8688", "#a39c9d"], most: 10},
    steam: {image: "smokePuff", perSecond: 1.8, lifetimeMs: [2200, 3400], boxUnits: [1.5, 0.5], drift: [0.4, -3.2, 1.6, -2], scale: [1, 1.5], grows: true, opacity: 0.75, colors: ["#ffffff"], most: 10},
    blownLeaves: {image: "blownLeaf", perSecond: 2.6, lifetimeMs: [3600, 5600], boxUnits: [110, 80], drift: [3, 1.5, 7, 4], scale: [0.9, 1.5], opacity: 0.95, colors: ["#ffffff", "#ffd9a0", "#ffb77a", "#d9f2b0"], most: 24},
    seedFluff: {image: "seedFluff", perSecond: 2.2, lifetimeMs: [3800, 6200], boxUnits: [110, 80], drift: [3, -1.2, 7, 0.8], scale: [0.7, 1.2], opacity: 0.85, colors: ["#ffffff", "#fff6c8"], most: 24},
    soot: {image: "seedFluff", perSecond: 2.4, lifetimeMs: [3600, 5600], boxUnits: [110, 80], drift: [1, -4, 4, -1.5], scale: [0.5, 1], opacity: 0.8, colors: ["#ffb26a", "#ff8a4a", "#5f5450"], most: 24},
    embers: {image: "seedFluff", perSecond: 5, lifetimeMs: [2400, 4200], boxUnits: [110, 80], drift: [-1, -7, 3, -3], scale: [0.6, 1.1], opacity: 0.95, colors: ["#ff6a3a", "#ffb04a", "#ff3a2a"], most: 30},
    glowDust: {image: "seedFluff", perSecond: 3, lifetimeMs: [3200, 6000], boxUnits: [110, 80], drift: [-1, -1.4, 1, 0.4], scale: [0.5, 0.9], opacity: 0.85, colors: ["#6ff2d2", "#a9fff0", "#ffd987"], most: 30},
};

const CURVES: Readonly<Record<string, readonly (readonly [time: number, value: number])[]>> = {
    swell: [[0, 0.5], [1, 1.9]],
    appearAndFade: [[0, 0], [0.15, 1], [0.6, 0.8], [1, 0]],
};

function curveOf(points: readonly (readonly [time: number, value: number])[]): object {
    const slopeTo = (index: number): number => index <= 0 || index >= points.length ? QUIET : (points[index][1] - points[index - 1][1]) / (points[index][0] - points[index - 1][0]);
    return {format: "jsengine-ease-curve", version: 1, keys: points.map(([time, value], index) => ({time, value, inTangent: slopeTo(index), outTangent: slopeTo(index + 1)}))};
}

export function airEffects(): Record<string, object> {
    const range = ([min, max]: readonly [number, number]): object => ({min, max}), none = {min: QUIET, max: QUIET};
    const effects = Object.entries(AIRS).map(([name, {image, perSecond, lifetimeMs, boxUnits, drift, scale, grows = false, opacity, colors, most}]) => [`${name}.asset.json`, {
        format: "jsengine-asset", version: 1, type: "ParticleEffect",
        fields: {
            seed: ONE, maxPerLayer: most,
            layers: [{
                image: {path: `sprites/${image}.png`}, frames: null, facesCamera: false, mesh: null, burst: QUIET, perSecond, lifetimeMs: range(lifetimeMs), offsetUnits: [0, 0, 0],
                start: {boxUnits: [...boxUnits, 0], aim: "Fan", direction: [1, 0, 0], spreadRad: QUIET, evenly: false, radiusUnits: none, speedUnitsPerSecond: none, minDriftUnitsPerSecond: [drift[0], drift[1], 0], maxDriftUnitsPerSecond: [drift[2], drift[3], 0]},
                forces: null, turn: null, scale: range(scale), scaleOverLife: grows ? {path: "effects/swell.curve.json"} : null, opacity, opacityOverLife: {path: "effects/appearAndFade.curve.json"}, colors, endColor: null, reports: false,
            }],
        },
    }] as const);
    return Object.fromEntries([...effects, ...Object.entries(CURVES).map(([name, points]) => [`${name}.curve.json`, curveOf(points)] as const)]);
}
