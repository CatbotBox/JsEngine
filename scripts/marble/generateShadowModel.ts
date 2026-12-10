import type * as FileSystem from "fs";

const MODEL_DIRECTORY = "demo/marble/models/shadow";
const OBJ_FILE = `${MODEL_DIRECTORY}/shadow.obj`;
const MTL_FILE = `${MODEL_DIRECTORY}/shadow.mtl`;
const MTL_NAME = "shadow.mtl";

const SEGMENTS = 20;
const CORE_RADIUS_FRACTION = 0.6;
const RIM_RADIUS_FRACTION = 1;
const CORE_SHADE = 0.8;
const RIM_SHADE = 1;
const DECIMALS = 6;
const TWO_PI = 2 * Math.PI;
const CENTRE_INDEX = 1;
const FIRST_CORE_INDEX = 2;
const UP_NORMAL_INDEX = 1;

function format(value: number): string {
    return value.toFixed(DECIMALS);
}

function ringVertex(radius: number, segment: number): string {
    const azimuth = TWO_PI * segment / SEGMENTS;
    return `v ${format(radius * Math.cos(azimuth))} 0.000000 ${format(radius * Math.sin(azimuth))}`;
}

function corner(index: number): string {
    return `${index}//${UP_NORMAL_INDEX}`;
}

function discObj(): string {
    const lines = [`mtllib ${MTL_NAME}`, "o Shadow", "v 0.000000 0.000000 0.000000"];
    for (let segment = 0; segment < SEGMENTS; segment++) lines.push(ringVertex(CORE_RADIUS_FRACTION, segment));
    for (let segment = 0; segment < SEGMENTS; segment++) lines.push(ringVertex(RIM_RADIUS_FRACTION, segment));
    lines.push("vn 0.000000 1.000000 0.000000", "s off");
    const core = (segment: number) => FIRST_CORE_INDEX + segment % SEGMENTS;
    const rim = (segment: number) => FIRST_CORE_INDEX + SEGMENTS + segment % SEGMENTS;
    lines.push("usemtl ShadowCore");
    for (let segment = 0; segment < SEGMENTS; segment++) {
        lines.push(`f ${corner(CENTRE_INDEX)} ${corner(core(segment + 1))} ${corner(core(segment))}`);
    }
    lines.push("usemtl ShadowRim");
    for (let segment = 0; segment < SEGMENTS; segment++) {
        lines.push(`f ${corner(core(segment))} ${corner(core(segment + 1))} ${corner(rim(segment + 1))}`);
        lines.push(`f ${corner(core(segment))} ${corner(rim(segment + 1))} ${corner(rim(segment))}`);
    }
    return lines.join("\n") + "\n";
}

function material(name: string, shade: number): string {
    return `newmtl ${name}\nKd ${shade} ${shade} ${shade}\n`;
}

const fs = require("fs") as typeof FileSystem;
fs.mkdirSync(MODEL_DIRECTORY, {recursive: true});
fs.writeFileSync(OBJ_FILE, discObj());
fs.writeFileSync(MTL_FILE, material("ShadowCore", CORE_SHADE) + material("ShadowRim", RIM_SHADE));
console.log(`wrote ${OBJ_FILE} (${SEGMENTS}-segment disc with a darker core) and ${MTL_FILE}`);
