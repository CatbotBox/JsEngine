import type * as FileSystem from "fs";
import {clamp01, smoothstep} from "./marble/boards/noise";
import {blended, EVEN_RELIEF, paintedJpeg, shaded} from "./marble/boards/surfaceImage";
import type {Rgb, SurfacePoint} from "./marble/boards/surfaceImage";

const MODEL_DIRECTORY = "demo/marble/models/marble";
const OBJ_FILE = `${MODEL_DIRECTORY}/marble.obj`;
const MTL_FILE = `${MODEL_DIRECTORY}/marble.mtl`;
const TEXTURE_FILE = `${MODEL_DIRECTORY}/marble.jpg`;
const MTL_NAME = "marble.mtl";
const TEXTURE_NAME = "marble.jpg";

const SEGMENTS = 32;
const RINGS = 20;
const DECIMALS = 4;

const TEXTURE_WIDTH_PIXELS = 256;
const TEXTURE_HEIGHT_PIXELS = 128;
const TEXTURE_QUALITY = 88;
const SPECULAR = 0.9;
const SHININESS = 64;
const GLOW = 0.22;
const GLASS: Rgb = [0.6, 0.7, 0.8];
const RIBBON_ORANGE: Rgb = [1, 0.36, 0.14];
const RIBBON_BLUE: Rgb = [0.13, 0.5, 0.98];
const RIBBON_GOLD: Rgb = [1, 0.78, 0.18];
const RIBBON_COLORS: readonly Rgb[] = [RIBBON_ORANGE, RIBBON_BLUE, RIBBON_GOLD];
const RIBBON_TWIST_RADIANS = 0.95;
const RIBBON_CORE_TURNS = 0.05;
const RIBBON_EDGE_TURNS = 0.09;
const POLE_GLASS_RADIUS = 0.3;
const HALF = 0.5;
const TWO_PI = 2 * Math.PI;

function format(value: number): string {
    return value.toFixed(DECIMALS);
}

function sphereObj(): string {
    const lines = [`mtllib ${MTL_NAME}`, "o Marble"];
    for (let ring = 0; ring <= RINGS; ring++) {
        const polar = Math.PI * ring / RINGS;
        for (let segment = 0; segment <= SEGMENTS; segment++) {
            const azimuth = TWO_PI * segment / SEGMENTS;
            const x = Math.sin(polar) * Math.cos(azimuth), y = Math.cos(polar), z = Math.sin(polar) * Math.sin(azimuth);
            lines.push(`v ${format(x)} ${format(y)} ${format(z)}`);
            lines.push(`vn ${format(x)} ${format(y)} ${format(z)}`);
            lines.push(`vt ${format(segment / SEGMENTS)} ${format(1 - ring / RINGS)}`);
        }
    }
    lines.push("usemtl Marble", "s 1");
    const rowVertices = SEGMENTS + 1;
    const corner = (ring: number, segment: number): string => {
        const index = ring * rowVertices + segment + 1;
        return `${index}/${index}/${index}`;
    };
    for (let ring = 0; ring < RINGS; ring++) {
        for (let segment = 0; segment < SEGMENTS; segment++) {
            const topLeft = corner(ring, segment), topRight = corner(ring, segment + 1);
            const bottomLeft = corner(ring + 1, segment), bottomRight = corner(ring + 1, segment + 1);
            if (ring > 0) lines.push(`f ${topLeft} ${topRight} ${bottomLeft}`);
            if (ring < RINGS - 1) lines.push(`f ${topRight} ${bottomRight} ${bottomLeft}`);
        }
    }
    return lines.join("\n") + "\n";
}

function materialText(): string {
    return [
        "newmtl Marble",
        "Kd 1.0 1.0 1.0",
        `Ks ${SPECULAR} ${SPECULAR} ${SPECULAR}`,
        `Ke ${GLOW} ${GLOW} ${GLOW}`,
        `Ns ${SHININESS}`,
        `map_Kd ${TEXTURE_NAME}`,
    ].join("\n") + "\n";
}

function ribbonPoint(u: number, v: number): SurfacePoint {
    const polar = Math.PI * (1 - v);
    const sector = (u + Math.cos(polar) * RIBBON_TWIST_RADIANS / TWO_PI + 1) * RIBBON_COLORS.length;
    const fromRibbon = Math.abs(sector - Math.floor(sector) - HALF) / RIBBON_COLORS.length;
    const sheet = 1 - smoothstep(RIBBON_CORE_TURNS, RIBBON_EDGE_TURNS, fromRibbon);
    const ribbon = sheet * smoothstep(0, POLE_GLASS_RADIUS, Math.sin(polar));
    const glass = shaded(GLASS, 1 - HALF * clamp01(fromRibbon / RIBBON_EDGE_TURNS - 1));
    return {color: blended(glass, RIBBON_COLORS[Math.floor(sector) % RIBBON_COLORS.length], ribbon), height: 0};
}

const fs = require("fs") as typeof FileSystem;
fs.mkdirSync(MODEL_DIRECTORY, {recursive: true});
fs.writeFileSync(OBJ_FILE, sphereObj());
fs.writeFileSync(MTL_FILE, materialText());
fs.writeFileSync(TEXTURE_FILE, paintedJpeg(TEXTURE_WIDTH_PIXELS, TEXTURE_HEIGHT_PIXELS, ribbonPoint, EVEN_RELIEF, TEXTURE_QUALITY));
console.log(`wrote ${OBJ_FILE} (${SEGMENTS}x${RINGS} sphere), ${MTL_FILE} and ${TEXTURE_FILE} (${TEXTURE_WIDTH_PIXELS}x${TEXTURE_HEIGHT_PIXELS})`);
