import {MeshWriter} from "./meshWriter";
import type {Point3} from "./meshWriter";

const TWO_PI = 2 * Math.PI;
const UP: Point3 = [0, 1, 0];
const FLOOR_Y = 0;
const LOW = -1;
const HIGH = 1;

const PAD_SEGMENTS = 24;
const SOCKET = "JumpSocket";
const SOCKET_SHADE = 1;
const SPRING_BRIGHT = "SpringBright";
const SPRING_DARK = "SpringDark";
const SPRING_BRIGHT_SHADE = 1;
const SPRING_BRIGHT_GLOW = 0.4;
const SPRING_DARK_SHADE = 0.22;
const SPRING_RINGS: readonly SpringRing[] = [
    {inner: 0, outer: 0.34, material: SPRING_BRIGHT},
    {inner: 0.34, outer: 0.58, material: SPRING_DARK},
    {inner: 0.58, outer: 1, material: SPRING_BRIGHT},
];

const RING = "LandingRing";
const RING_INNER = 0.62;
const RING_SHADE = 1;
const RING_GLOW = 0.6;

const BELT_TOP = "BeltTop";
const BELT_RAIL = "BeltRail";
const BELT_TOP_SHADE = 1;
const BELT_RAIL_SHADE = 0.4;
const BELT_RAIL_INNER_X = 0.9;

const ARROW = "BeltArrow";
const ARROW_SHADE = 1;
const ARROW_GLOW = 0.35;
const ARROW_THICKNESS_Z = 0.95;

interface SpringRing {
    readonly inner: number;
    readonly outer: number;
    readonly material: string;
}

function ringPoint(radius: number, y: number, segment: number): Point3 {
    const azimuth = TWO_PI * segment / PAD_SEGMENTS;
    return [radius * Math.cos(azimuth), y, radius * Math.sin(azimuth)];
}

function addRing(mesh: MeshWriter, material: string, inner: number, outer: number, y: number): void {
    for (let segment = 0; segment < PAD_SEGMENTS; segment++) {
        const outerNext = ringPoint(outer, y, segment + 1), outerHere = ringPoint(outer, y, segment);
        if (inner === 0) mesh.facedTriangle(material, UP, ringPoint(inner, y, segment), outerNext, outerHere);
        else mesh.facedQuad(material, UP, ringPoint(inner, y, segment + 1), outerNext, outerHere, ringPoint(inner, y, segment));
    }
}

export function jumpSocketMesh(): MeshWriter {
    const mesh = new MeshWriter("JumpSocket");
    addRing(mesh, SOCKET, 0, HIGH, FLOOR_Y);
    mesh.material(SOCKET, SOCKET_SHADE);
    return mesh;
}

export function jumpSpringMesh(): MeshWriter {
    const mesh = new MeshWriter("JumpSpring");
    for (const {inner, outer, material} of SPRING_RINGS) addRing(mesh, material, inner, outer, HIGH);
    for (let segment = 0; segment < PAD_SEGMENTS; segment++) {
        mesh.flatQuad(SPRING_DARK, ringPoint(HIGH, HIGH, segment), ringPoint(HIGH, HIGH, segment + 1), ringPoint(HIGH, LOW, segment + 1), ringPoint(HIGH, LOW, segment));
    }
    mesh.material(SPRING_BRIGHT, SPRING_BRIGHT_SHADE, SPRING_BRIGHT_GLOW);
    mesh.material(SPRING_DARK, SPRING_DARK_SHADE);
    return mesh;
}

export function landingRingMesh(): MeshWriter {
    const mesh = new MeshWriter("LandingRing");
    addRing(mesh, RING, RING_INNER, HIGH, FLOOR_Y);
    mesh.material(RING, RING_SHADE, RING_GLOW);
    return mesh;
}

function addTopStrip(mesh: MeshWriter, material: string, x0: number, x1: number): void {
    mesh.facedQuad(material, UP, [x0, HIGH, HIGH], [x1, HIGH, HIGH], [x1, HIGH, LOW], [x0, HIGH, LOW]);
}

export function conveyorBeltMesh(): MeshWriter {
    const mesh = new MeshWriter("ConveyorBelt");
    addTopStrip(mesh, BELT_RAIL, LOW, -BELT_RAIL_INNER_X);
    addTopStrip(mesh, BELT_TOP, -BELT_RAIL_INNER_X, BELT_RAIL_INNER_X);
    addTopStrip(mesh, BELT_RAIL, BELT_RAIL_INNER_X, HIGH);
    mesh.flatQuad(BELT_RAIL, [LOW, LOW, LOW], [LOW, HIGH, LOW], [HIGH, HIGH, LOW], [HIGH, LOW, LOW]);
    mesh.flatQuad(BELT_RAIL, [HIGH, LOW, HIGH], [HIGH, HIGH, HIGH], [LOW, HIGH, HIGH], [LOW, LOW, HIGH]);
    mesh.flatQuad(BELT_RAIL, [LOW, LOW, HIGH], [LOW, HIGH, HIGH], [LOW, HIGH, LOW], [LOW, LOW, LOW]);
    mesh.flatQuad(BELT_RAIL, [HIGH, LOW, LOW], [HIGH, HIGH, LOW], [HIGH, HIGH, HIGH], [HIGH, LOW, HIGH]);
    mesh.material(BELT_TOP, BELT_TOP_SHADE);
    mesh.material(BELT_RAIL, BELT_RAIL_SHADE);
    return mesh;
}

export function conveyorArrowMesh(): MeshWriter {
    const mesh = new MeshWriter("ConveyorArrow"), y = FLOOR_Y, armTip = LOW + ARROW_THICKNESS_Z, headInner = HIGH - ARROW_THICKNESS_Z;
    mesh.facedQuad(ARROW, UP, [0, y, HIGH], [HIGH, y, armTip], [HIGH, y, LOW], [0, y, headInner]);
    mesh.facedQuad(ARROW, UP, [LOW, y, armTip], [0, y, HIGH], [0, y, headInner], [LOW, y, LOW]);
    mesh.material(ARROW, ARROW_SHADE, ARROW_GLOW);
    return mesh;
}
