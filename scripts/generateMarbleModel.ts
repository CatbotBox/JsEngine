import type * as FileSystem from "fs";
import {encodePng} from "../src/engine/assets/image/png";
import {nodeDeflate} from "../src/hosts/terminal";

const MODEL_DIRECTORY = "demo/marble/models/marble";
const OBJ_FILE = `${MODEL_DIRECTORY}/marble.obj`;
const MTL_FILE = `${MODEL_DIRECTORY}/marble.mtl`;
const TEXTURE_FILE = `${MODEL_DIRECTORY}/marble.png`;
const MTL_NAME = "marble.mtl";
const TEXTURE_NAME = "marble.png";

const SEGMENTS = 24;
const RINGS = 16;
const DECIMALS = 6;

const TEXTURE_WIDTH_PIXELS = 128;
const TEXTURE_HEIGHT_PIXELS = 64;
const RGBA_CHANNELS = 4;
const OPAQUE_ALPHA = 255;
const GLOW = 0.3;
const GLASS = [236, 238, 244];
const SWIRL_COLORS = [[230, 92, 52], [52, 150, 214], [246, 196, 64]];
const SWIRLS = SWIRL_COLORS.length;
const SWIRL_TWIST_TURNS = 0.75;
const SWIRL_HALF_WIDTH_TURNS = 0.07;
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

function swirlColorAt(u: number, v: number): readonly number[] {
    const twisted = u + SWIRL_TWIST_TURNS * v;
    for (let swirl = 0; swirl < SWIRLS; swirl++) {
        const center = swirl / SWIRLS;
        const offset = Math.abs(twisted - center - Math.round(twisted - center));
        if (offset < SWIRL_HALF_WIDTH_TURNS) return SWIRL_COLORS[swirl];
    }
    return GLASS;
}

function swirlTexture(): Uint8Array {
    const rgba = new Uint8Array(TEXTURE_WIDTH_PIXELS * TEXTURE_HEIGHT_PIXELS * RGBA_CHANNELS);
    for (let y = 0; y < TEXTURE_HEIGHT_PIXELS; y++) {
        for (let x = 0; x < TEXTURE_WIDTH_PIXELS; x++) {
            const color = swirlColorAt(x / TEXTURE_WIDTH_PIXELS, y / TEXTURE_HEIGHT_PIXELS);
            const i = (y * TEXTURE_WIDTH_PIXELS + x) * RGBA_CHANNELS;
            rgba[i] = color[0];
            rgba[i + 1] = color[1];
            rgba[i + 2] = color[2];
            rgba[i + 3] = OPAQUE_ALPHA;
        }
    }
    return rgba;
}

const fs = require("fs") as typeof FileSystem;
fs.mkdirSync(MODEL_DIRECTORY, {recursive: true});
fs.writeFileSync(OBJ_FILE, sphereObj());
fs.writeFileSync(MTL_FILE, `newmtl Marble\nKd 1.0 1.0 1.0\nKs 0.9 0.9 0.9\nKe ${GLOW} ${GLOW} ${GLOW}\nNs 64\nmap_Kd ${TEXTURE_NAME}\n`);
fs.writeFileSync(TEXTURE_FILE, encodePng(TEXTURE_WIDTH_PIXELS, TEXTURE_HEIGHT_PIXELS, swirlTexture(), nodeDeflate));
console.log(`wrote ${OBJ_FILE} (${SEGMENTS}x${RINGS} sphere), ${MTL_FILE} and ${TEXTURE_FILE} (${TEXTURE_WIDTH_PIXELS}x${TEXTURE_HEIGHT_PIXELS})`);
