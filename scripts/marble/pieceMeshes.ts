import {MeshWriter} from "./meshWriter";
import type {Point3} from "./meshWriter";

const TWO_PI = 2 * Math.PI;
const UNIT_RADIUS = 1;
const GIRDLE_Y = 0;

const GEM_FACETS = 6;
const GEM_CROWN_HEIGHT = 0.9;
const GEM_PAVILION_DEPTH = 1.5;
const GEM_BRIGHT_SHADE = 1;
const GEM_DIM_SHADE = 0.7;
const GEM_GLOW = 0.6;

const BUMPER_SEGMENTS = 20;
const BUMPER_CAP_RADIUS = 0.6;
const BUMPER_TOP = 1;
const BUMPER_BOTTOM = -1;
const BUMPER_SIDE_SHADE = 0.7;
const BUMPER_RIM_SHADE = 0.85;
const BUMPER_CAP_SHADE = 1;
const BUMPER_CAP_GLOW = 0.3;

const PAD_HALF_SIZE = 1;
const PAD_PLATE_SHADE = 0.3;
const PAD_ARROW_SHADE = 1;
const PAD_ARROW_GLOW = 0.45;
const PAD_ARROW_LIFT = 0.02;
const PAD_HEAD_TIP_Z = 0.9;
const PAD_HEAD_BASE_Z = 0;
const PAD_HEAD_HALF_WIDTH = 0.85;
const PAD_SHAFT_HALF_WIDTH = 0.38;
const PAD_TAIL_Z = -0.85;

const UP: Point3 = [0, 1, 0];
const GEM_BRIGHT = "GemBright";
const GEM_DIM = "GemDim";
const BUMPER_SIDE = "BumperSide";
const BUMPER_RIM = "BumperRim";
const BUMPER_CAP = "BumperCap";
const PAD_PLATE = "PadPlate";
const PAD_ARROW = "PadArrow";
const EVEN = 2;
const FIRST = 0;

function ringPoint(radius: number, y: number, segment: number, segments: number): Point3 {
    const azimuth = TWO_PI * segment / segments;
    return [radius * Math.cos(azimuth), y, radius * Math.sin(azimuth)];
}

export function gemMesh(): MeshWriter {
    const mesh = new MeshWriter("Gem");
    const top: Point3 = [0, GEM_CROWN_HEIGHT, 0], bottom: Point3 = [0, -GEM_PAVILION_DEPTH, 0];
    for (let facet = 0; facet < GEM_FACETS; facet++) {
        const here = ringPoint(UNIT_RADIUS, GIRDLE_Y, facet, GEM_FACETS), next = ringPoint(UNIT_RADIUS, GIRDLE_Y, facet + 1, GEM_FACETS);
        const material = facet % EVEN === FIRST ? GEM_BRIGHT : GEM_DIM;
        mesh.flatTriangle(material, top, next, here);
        mesh.flatTriangle(material === GEM_BRIGHT ? GEM_DIM : GEM_BRIGHT, bottom, here, next);
    }
    mesh.material(GEM_BRIGHT, GEM_BRIGHT_SHADE, GEM_GLOW);
    mesh.material(GEM_DIM, GEM_DIM_SHADE, GEM_GLOW);
    return mesh;
}

export function bumperMesh(): MeshWriter {
    const mesh = new MeshWriter("Bumper");
    const centre: Point3 = [0, BUMPER_TOP, 0];
    for (let segment = 0; segment < BUMPER_SEGMENTS; segment++) {
        const topHere = ringPoint(UNIT_RADIUS, BUMPER_TOP, segment, BUMPER_SEGMENTS), topNext = ringPoint(UNIT_RADIUS, BUMPER_TOP, segment + 1, BUMPER_SEGMENTS);
        const bottomHere = ringPoint(UNIT_RADIUS, BUMPER_BOTTOM, segment, BUMPER_SEGMENTS), bottomNext = ringPoint(UNIT_RADIUS, BUMPER_BOTTOM, segment + 1, BUMPER_SEGMENTS);
        const capHere = ringPoint(BUMPER_CAP_RADIUS, BUMPER_TOP, segment, BUMPER_SEGMENTS), capNext = ringPoint(BUMPER_CAP_RADIUS, BUMPER_TOP, segment + 1, BUMPER_SEGMENTS);
        mesh.flatQuad(BUMPER_SIDE, topHere, topNext, bottomNext, bottomHere);
        mesh.facedQuad(BUMPER_RIM, UP, capHere, capNext, topNext, topHere);
        mesh.facedTriangle(BUMPER_CAP, UP, centre, capNext, capHere);
    }
    mesh.material(BUMPER_SIDE, BUMPER_SIDE_SHADE);
    mesh.material(BUMPER_RIM, BUMPER_RIM_SHADE);
    mesh.material(BUMPER_CAP, BUMPER_CAP_SHADE, BUMPER_CAP_GLOW);
    return mesh;
}

function addArrow(mesh: MeshWriter): void {
    const y = PAD_ARROW_LIFT;
    mesh.facedTriangle(PAD_ARROW, UP, [0, y, PAD_HEAD_TIP_Z], [PAD_HEAD_HALF_WIDTH, y, PAD_HEAD_BASE_Z], [-PAD_HEAD_HALF_WIDTH, y, PAD_HEAD_BASE_Z]);
    mesh.facedQuad(PAD_ARROW, UP, [-PAD_SHAFT_HALF_WIDTH, y, PAD_HEAD_BASE_Z], [PAD_SHAFT_HALF_WIDTH, y, PAD_HEAD_BASE_Z], [PAD_SHAFT_HALF_WIDTH, y, PAD_TAIL_Z], [-PAD_SHAFT_HALF_WIDTH, y, PAD_TAIL_Z]);
}

export function boostPadMesh(): MeshWriter {
    const mesh = new MeshWriter("BoostPad"), edge = PAD_HALF_SIZE;
    mesh.facedQuad(PAD_PLATE, UP, [-edge, 0, edge], [edge, 0, edge], [edge, 0, -edge], [-edge, 0, -edge]);
    addArrow(mesh);
    mesh.material(PAD_PLATE, PAD_PLATE_SHADE);
    mesh.material(PAD_ARROW, PAD_ARROW_SHADE, PAD_ARROW_GLOW);
    return mesh;
}

