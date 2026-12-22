import type * as FileSystem from "fs";
import {ease, Ease} from "../../src/engine/animation";

const MODELS_DIRECTORY = "demo/marble/models";
const BACKDROP_DIRECTORY = `${MODELS_DIRECTORY}/backdrop`;
const BACKDROP_OBJ_FILE = `${BACKDROP_DIRECTORY}/backdrop.obj`;
const BACKDROP_MTL_FILE = `${BACKDROP_DIRECTORY}/backdrop.mtl`;
const BACKDROP_MTL_NAME = "backdrop.mtl";

const TWO_PI = 2 * Math.PI;
const SEGMENTS = 48;
const DECIMALS = 4;
const CENTRE_INDEX = 1;
const FIRST_RING_INDEX = 2;
const TOWARD_VIEWER_NORMAL_INDEX = 1;
const INNERMOST_BAND = 0;
const PREVIOUS_BAND = 1;
const NEXT_SEGMENT = 1;
const HALF = 0.5;
const DISPLAY_GAMMA = 2.2;
const GLOW_DECIMALS = 3;

const CORE_RADIUS_UNITS = 12;
const PEAK_RADIUS_UNITS = 28;
const FADED_RADIUS_UNITS = 52;
const BAND_WIDTH_UNITS = 1.5;
const SKIRT_RADIUS_UNITS = 120;
const CORE_BRIGHTNESS = 0.42;
const PEAK_BRIGHTNESS = 1;
const EDGE_BRIGHTNESS = 0.5;

interface Band {
    readonly outerRadiusUnits: number;
    readonly glow: number;
}

function brightnessAt(radiusUnits: number): number {
    if (radiusUnits <= PEAK_RADIUS_UNITS) {
        return CORE_BRIGHTNESS + (PEAK_BRIGHTNESS - CORE_BRIGHTNESS) * ease(Ease.SineInOut, (radiusUnits - CORE_RADIUS_UNITS) / (PEAK_RADIUS_UNITS - CORE_RADIUS_UNITS));
    }
    return PEAK_BRIGHTNESS + (EDGE_BRIGHTNESS - PEAK_BRIGHTNESS) * ease(Ease.SineInOut, (radiusUnits - PEAK_RADIUS_UNITS) / (FADED_RADIUS_UNITS - PEAK_RADIUS_UNITS));
}

function glowOf(brightness: number): number {
    return Number(Math.pow(brightness, DISPLAY_GAMMA).toFixed(GLOW_DECIMALS));
}

function bands(): Band[] {
    const list: Band[] = [{outerRadiusUnits: CORE_RADIUS_UNITS, glow: glowOf(CORE_BRIGHTNESS)}];
    for (let inner = CORE_RADIUS_UNITS; inner < FADED_RADIUS_UNITS; inner += BAND_WIDTH_UNITS) {
        list.push({outerRadiusUnits: inner + BAND_WIDTH_UNITS, glow: glowOf(brightnessAt(inner + BAND_WIDTH_UNITS * HALF))});
    }
    list.push({outerRadiusUnits: SKIRT_RADIUS_UNITS, glow: glowOf(EDGE_BRIGHTNESS)});
    return list;
}

const BANDS = bands();

function bandMaterial(bandIndex: number): string {
    return `Band${bandIndex}`;
}

function format(value: number): string {
    return value.toFixed(DECIMALS);
}

function corner(index: number): string {
    return `${index}//${TOWARD_VIEWER_NORMAL_INDEX}`;
}

function onRing(bandIndex: number, segment: number): number {
    return FIRST_RING_INDEX + bandIndex * SEGMENTS + segment % SEGMENTS;
}

function backdropObj(): string {
    const lines = [`mtllib ${BACKDROP_MTL_NAME}`, "o Backdrop", "v 0.0000 0.0000 0.0000"];
    for (const band of BANDS) {
        for (let segment = 0; segment < SEGMENTS; segment++) {
            const azimuth = TWO_PI * segment / SEGMENTS;
            lines.push(`v ${format(band.outerRadiusUnits * Math.cos(azimuth))} ${format(band.outerRadiusUnits * Math.sin(azimuth))} 0.0000`);
        }
    }
    lines.push("vn 0.0000 0.0000 -1.0000", "s off", `usemtl ${bandMaterial(INNERMOST_BAND)}`);
    for (let segment = 0; segment < SEGMENTS; segment++) {
        lines.push(`f ${corner(CENTRE_INDEX)} ${corner(onRing(INNERMOST_BAND, segment + NEXT_SEGMENT))} ${corner(onRing(INNERMOST_BAND, segment))}`);
    }
    for (let bandIndex = INNERMOST_BAND + PREVIOUS_BAND; bandIndex < BANDS.length; bandIndex++) {
        const inner = bandIndex - PREVIOUS_BAND;
        lines.push(`usemtl ${bandMaterial(bandIndex)}`);
        for (let segment = 0; segment < SEGMENTS; segment++) {
            lines.push(`f ${corner(onRing(inner, segment))} ${corner(onRing(inner, segment + NEXT_SEGMENT))} ${corner(onRing(bandIndex, segment + NEXT_SEGMENT))}`);
            lines.push(`f ${corner(onRing(inner, segment))} ${corner(onRing(bandIndex, segment + NEXT_SEGMENT))} ${corner(onRing(bandIndex, segment))}`);
        }
    }
    return lines.join("\n") + "\n";
}

function backdropMtl(): string {
    return BANDS.map((band, bandIndex) => `newmtl ${bandMaterial(bandIndex)}\nKd 0 0 0\nKe ${band.glow} ${band.glow} ${band.glow}\n`).join("");
}

const fs = require("fs") as typeof FileSystem;
fs.mkdirSync(BACKDROP_DIRECTORY, {recursive: true});
fs.writeFileSync(BACKDROP_OBJ_FILE, backdropObj());
fs.writeFileSync(BACKDROP_MTL_FILE, backdropMtl());
console.log(`wrote ${BACKDROP_OBJ_FILE} (${SEGMENTS}-segment disc of ${BANDS.length} unlit bands, brightest in a ring around a dark core) and its materials`);
