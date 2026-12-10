import type * as FileSystem from "fs";

const MODELS_DIRECTORY = "demo/marble/models";
const SHADOW_DIRECTORY = `${MODELS_DIRECTORY}/shadow`;
const SHADOW_OBJ_FILE = `${SHADOW_DIRECTORY}/shadow.obj`;
const SHADOW_MTL_FILE = `${SHADOW_DIRECTORY}/shadow.mtl`;
const SHADOW_MTL_NAME = "shadow.mtl";
const SPARKLE_DIRECTORY = `${MODELS_DIRECTORY}/sparkle`;
const SPARKLE_OBJ_FILE = `${SPARKLE_DIRECTORY}/sparkle.obj`;
const SPARKLE_MTL_FILE = `${SPARKLE_DIRECTORY}/sparkle.mtl`;
const SPARKLE_MTL_NAME = "sparkle.mtl";
const GHOST_DIRECTORY = `${MODELS_DIRECTORY}/raceGhost`;
const GHOST_OBJ_FILE = `${GHOST_DIRECTORY}/raceGhost.obj`;
const GHOST_MTL_FILE = `${GHOST_DIRECTORY}/raceGhost.mtl`;
const GHOST_MTL_NAME = "raceGhost.mtl";

const SEGMENTS = 20;
const CORE_RADIUS_FRACTION = 0.6;
const RIM_RADIUS_FRACTION = 1;
const CORE_SHADE = 0.8;
const RIM_SHADE = 1;
const SPARKLE_SHADE = 1;
const SPARKLE_GLOW = 0.35;
const GHOST_SEGMENTS = 18;
const GHOST_RINGS = 12;
const GHOST_SHADE = 1;
const GHOST_GLOW = 0.25;
const DECIMALS = 6;
const TWO_PI = 2 * Math.PI;
const CENTRE_INDEX = 1;
const FIRST_CORE_INDEX = 2;
const UP_NORMAL_INDEX = 1;
const OBJ_FIRST_INDEX = 1;
const CORNER_SIDE = 1;
const QUARTER_TURNS = 4;
const NORMALS_PER_QUARTER = 2;
const FACE_DIAGONAL_SCALE = 1 / Math.sqrt(3);
const TOP_INDEX = 5;
const BOTTOM_INDEX = 6;
const SPARKLE_VERTICES: readonly (readonly [number, number, number])[] = [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, 1, 0], [0, -1, 0]];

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
    const lines = [`mtllib ${SHADOW_MTL_NAME}`, "o Shadow", "v 0.000000 0.000000 0.000000"];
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

function octahedronObj(): string {
    const lines = [`mtllib ${SPARKLE_MTL_NAME}`, "o Sparkle"];
    for (const [x, y, z] of SPARKLE_VERTICES) lines.push(`v ${format(x)} ${format(y)} ${format(z)}`);
    for (let quarter = 0; quarter < QUARTER_TURNS; quarter++) {
        const here = SPARKLE_VERTICES[quarter], next = SPARKLE_VERTICES[(quarter + 1) % QUARTER_TURNS];
        const sideX = format((here[0] + next[0]) * FACE_DIAGONAL_SCALE), sideZ = format((here[2] + next[2]) * FACE_DIAGONAL_SCALE), up = CORNER_SIDE * FACE_DIAGONAL_SCALE;
        lines.push(`vn ${sideX} ${format(up)} ${sideZ}`, `vn ${sideX} ${format(-up)} ${sideZ}`);
    }
    lines.push("usemtl Sparkle", "s off");
    for (let quarter = 0; quarter < QUARTER_TURNS; quarter++) {
        const top = quarter * NORMALS_PER_QUARTER + OBJ_FIRST_INDEX, bottom = top + OBJ_FIRST_INDEX;
        const here = quarter + OBJ_FIRST_INDEX, next = (quarter + 1) % QUARTER_TURNS + OBJ_FIRST_INDEX;
        lines.push(`f ${TOP_INDEX}//${top} ${next}//${top} ${here}//${top}`);
        lines.push(`f ${BOTTOM_INDEX}//${bottom} ${here}//${bottom} ${next}//${bottom}`);
    }
    return lines.join("\n") + "\n";
}

function ghostSphereObj(): string {
    const lines = [`mtllib ${GHOST_MTL_NAME}`, "o RaceGhost"];
    for (let ring = 0; ring <= GHOST_RINGS; ring++) {
        const polar = Math.PI * ring / GHOST_RINGS;
        for (let segment = 0; segment <= GHOST_SEGMENTS; segment++) {
            const azimuth = TWO_PI * segment / GHOST_SEGMENTS;
            const x = Math.sin(polar) * Math.cos(azimuth), y = Math.cos(polar), z = Math.sin(polar) * Math.sin(azimuth);
            lines.push(`v ${format(x)} ${format(y)} ${format(z)}`, `vn ${format(x)} ${format(y)} ${format(z)}`);
        }
    }
    lines.push("usemtl RaceGhost", "s 1");
    const rowVertices = GHOST_SEGMENTS + 1;
    const vertex = (ring: number, segment: number): string => {
        const index = ring * rowVertices + segment + OBJ_FIRST_INDEX;
        return `${index}//${index}`;
    };
    for (let ring = 0; ring < GHOST_RINGS; ring++) {
        for (let segment = 0; segment < GHOST_SEGMENTS; segment++) {
            const topLeft = vertex(ring, segment), topRight = vertex(ring, segment + 1);
            const bottomLeft = vertex(ring + 1, segment), bottomRight = vertex(ring + 1, segment + 1);
            if (ring > 0) lines.push(`f ${topLeft} ${topRight} ${bottomLeft}`);
            if (ring < GHOST_RINGS - 1) lines.push(`f ${topRight} ${bottomRight} ${bottomLeft}`);
        }
    }
    return lines.join("\n") + "\n";
}

function material(name: string, shade: number): string {
    return `newmtl ${name}\nKd ${shade} ${shade} ${shade}\n`;
}

function glowingMaterial(name: string, shade: number, glow: number): string {
    return `${material(name, shade)}Ke ${glow} ${glow} ${glow}\n`;
}

const fs = require("fs") as typeof FileSystem;
fs.mkdirSync(SHADOW_DIRECTORY, {recursive: true});
fs.writeFileSync(SHADOW_OBJ_FILE, discObj());
fs.writeFileSync(SHADOW_MTL_FILE, material("ShadowCore", CORE_SHADE) + material("ShadowRim", RIM_SHADE));
fs.mkdirSync(SPARKLE_DIRECTORY, {recursive: true});
fs.writeFileSync(SPARKLE_OBJ_FILE, octahedronObj());
fs.writeFileSync(SPARKLE_MTL_FILE, glowingMaterial("Sparkle", SPARKLE_SHADE, SPARKLE_GLOW));
fs.mkdirSync(GHOST_DIRECTORY, {recursive: true});
fs.writeFileSync(GHOST_OBJ_FILE, ghostSphereObj());
fs.writeFileSync(GHOST_MTL_FILE, glowingMaterial("RaceGhost", GHOST_SHADE, GHOST_GLOW));
console.log(`wrote ${SHADOW_OBJ_FILE} (${SEGMENTS}-segment disc with a darker core), ${SPARKLE_OBJ_FILE} (glowing octahedron), ${GHOST_OBJ_FILE} (plain ${GHOST_SEGMENTS}x${GHOST_RINGS} sphere) and their materials`);
