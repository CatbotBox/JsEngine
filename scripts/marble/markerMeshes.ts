import {MeshWriter} from "./meshWriter";
import type {Point3} from "./meshWriter";

const TWO_PI = 2 * Math.PI;
const UP: Point3 = [0, 1, 0];
const EVEN = 2;
const FIRST = 0;
const PAD_EDGE = 1;
const PLATE_Y = 0;
const MARK_Y = 0.01;

const PLATE = "Plate";
const MARK = "Mark";
const PLATE_SHADE = 0.6;
const MARK_SHADE = 1;
const MARK_GLOW = 0.35;

const RING_SEGMENTS = 24;
const RING_OUTER = 0.8;
const RING_INNER = 0.48;

const DIAMOND_REACH = 0.85;
const DIAMOND_HOLE = 0.35;

const GOAL_CHECKS = 4;
const GOAL_DARK = "GoalDark";
const GOAL_LIGHT = "GoalLight";
const GOAL_DARK_SHADE = 0.45;
const GOAL_LIGHT_SHADE = 1;
const GOAL_LIGHT_GLOW = 0.25;
const FLAG_POLE = "FlagPole";
const FLAG_CLOTH = "FlagCloth";
const FLAG_POLE_SHADE = 0.35;
const FLAG_CLOTH_SHADE = 1;
const FLAG_CLOTH_GLOW = 0.3;
const FLAG_FOOT_X = 0.8;
const FLAG_FOOT_Z = 0.7;
const FLAG_POLE_HALF = 0.05;
const FLAG_HEIGHT = 1.3;
const FLAG_CLOTH_DROP = 0.55;
const FLAG_CLOTH_REACH = 0.7;

const BUTTON_TOP = 1;
const BUTTON_BOTTOM = -1;
const BUTTON_SIDE = "ButtonSide";
const BUTTON_LIGHT = "ButtonLight";
const BUTTON_DARK = "ButtonDark";
const BUTTON_SIDE_SHADE = 0.8;
const BUTTON_LIGHT_SHADE = 1;
const BUTTON_LIGHT_GLOW = 0.2;
const BUTTON_DARK_SHADE = 0.4;
const BUTTON_BARS = 5;
const BUTTON_CHECKS = 3;

const GATE_LOW = -1;
const GATE_HIGH = 1;
const GATE_CHECK_COLUMNS = 8;
const GATE_CHECK_ROWS = 2;
const GATE_LIGHT = "GateLight";
const GATE_DARK = "GateDark";
const GATE_LIGHT_SHADE = 1;
const GATE_LIGHT_GLOW = 0.15;
const GATE_DARK_SHADE = 0.4;

type CellMaterial = (column: number, row: number) => string;

function plate(mesh: MeshWriter): void {
    mesh.facedQuad(PLATE, UP, [-PAD_EDGE, PLATE_Y, PAD_EDGE], [PAD_EDGE, PLATE_Y, PAD_EDGE], [PAD_EDGE, PLATE_Y, -PAD_EDGE], [-PAD_EDGE, PLATE_Y, -PAD_EDGE]);
}

function ringPoint(radius: number, segment: number): Point3 {
    const azimuth = TWO_PI * segment / RING_SEGMENTS;
    return [radius * Math.cos(azimuth), MARK_Y, radius * Math.sin(azimuth)];
}

function padMaterials(mesh: MeshWriter): MeshWriter {
    mesh.material(PLATE, PLATE_SHADE);
    mesh.material(MARK, MARK_SHADE, MARK_GLOW);
    return mesh;
}

export function startPadMesh(): MeshWriter {
    const mesh = new MeshWriter("StartPad");
    plate(mesh);
    for (let segment = 0; segment < RING_SEGMENTS; segment++) {
        mesh.facedQuad(MARK, UP, ringPoint(RING_INNER, segment + 1), ringPoint(RING_OUTER, segment + 1), ringPoint(RING_OUTER, segment), ringPoint(RING_INNER, segment));
    }
    return padMaterials(mesh);
}

export function checkpointPadMesh(): MeshWriter {
    const mesh = new MeshWriter("CheckpointPad");
    plate(mesh);
    const outer: Point3[] = [[0, MARK_Y, DIAMOND_REACH], [DIAMOND_REACH, MARK_Y, 0], [0, MARK_Y, -DIAMOND_REACH], [-DIAMOND_REACH, MARK_Y, 0]];
    const inner: Point3[] = [[0, MARK_Y, DIAMOND_HOLE], [DIAMOND_HOLE, MARK_Y, 0], [0, MARK_Y, -DIAMOND_HOLE], [-DIAMOND_HOLE, MARK_Y, 0]];
    for (let corner = 0; corner < outer.length; corner++) {
        const next = (corner + 1) % outer.length;
        mesh.facedQuad(MARK, UP, inner[corner], outer[corner], outer[next], inner[next]);
    }
    return padMaterials(mesh);
}

function checkerTop(mesh: MeshWriter, checks: number, y: number, materialOf: CellMaterial): void {
    const width = 2 * PAD_EDGE / checks;
    for (let column = 0; column < checks; column++) {
        for (let row = 0; row < checks; row++) {
            const x0 = -PAD_EDGE + column * width, x1 = x0 + width, z0 = -PAD_EDGE + row * width, z1 = z0 + width;
            mesh.facedQuad(materialOf(column, row), UP, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]);
        }
    }
}

function checkered(light: string, dark: string): CellMaterial {
    return (column, row) => (column + row) % EVEN === FIRST ? light : dark;
}

function addFlag(mesh: MeshWriter): void {
    const x0 = FLAG_FOOT_X - FLAG_POLE_HALF, x1 = FLAG_FOOT_X + FLAG_POLE_HALF, z0 = FLAG_FOOT_Z - FLAG_POLE_HALF, z1 = FLAG_FOOT_Z + FLAG_POLE_HALF;
    mesh.flatQuad(FLAG_POLE, [x0, PLATE_Y, z0], [x0, FLAG_HEIGHT, z0], [x1, FLAG_HEIGHT, z0], [x1, PLATE_Y, z0]);
    mesh.flatQuad(FLAG_POLE, [x1, PLATE_Y, z0], [x1, FLAG_HEIGHT, z0], [x1, FLAG_HEIGHT, z1], [x1, PLATE_Y, z1]);
    mesh.flatQuad(FLAG_POLE, [x1, PLATE_Y, z1], [x1, FLAG_HEIGHT, z1], [x0, FLAG_HEIGHT, z1], [x0, PLATE_Y, z1]);
    mesh.flatQuad(FLAG_POLE, [x0, PLATE_Y, z1], [x0, FLAG_HEIGHT, z1], [x0, FLAG_HEIGHT, z0], [x0, PLATE_Y, z0]);
    const top: Point3 = [x0, FLAG_HEIGHT, FLAG_FOOT_Z], bottom: Point3 = [x0, FLAG_HEIGHT - FLAG_CLOTH_DROP, FLAG_FOOT_Z];
    const tip: Point3 = [x0 - FLAG_CLOTH_REACH, FLAG_HEIGHT - FLAG_CLOTH_DROP / EVEN, FLAG_FOOT_Z];
    mesh.flatTriangle(FLAG_CLOTH, top, tip, bottom);
    mesh.flatTriangle(FLAG_CLOTH, top, bottom, tip);
}

export function goalPadMesh(): MeshWriter {
    const mesh = new MeshWriter("GoalPad");
    checkerTop(mesh, GOAL_CHECKS, PLATE_Y, checkered(GOAL_LIGHT, GOAL_DARK));
    addFlag(mesh);
    mesh.material(GOAL_DARK, GOAL_DARK_SHADE);
    mesh.material(GOAL_LIGHT, GOAL_LIGHT_SHADE, GOAL_LIGHT_GLOW);
    mesh.material(FLAG_POLE, FLAG_POLE_SHADE);
    mesh.material(FLAG_CLOTH, FLAG_CLOTH_SHADE, FLAG_CLOTH_GLOW);
    return mesh;
}

function buttonSides(mesh: MeshWriter): void {
    const low = BUTTON_BOTTOM, high = BUTTON_TOP, edge = PAD_EDGE;
    mesh.flatQuad(BUTTON_SIDE, [-edge, low, -edge], [-edge, high, -edge], [edge, high, -edge], [edge, low, -edge]);
    mesh.flatQuad(BUTTON_SIDE, [edge, low, -edge], [edge, high, -edge], [edge, high, edge], [edge, low, edge]);
    mesh.flatQuad(BUTTON_SIDE, [edge, low, edge], [edge, high, edge], [-edge, high, edge], [-edge, low, edge]);
    mesh.flatQuad(BUTTON_SIDE, [-edge, low, edge], [-edge, high, edge], [-edge, high, -edge], [-edge, low, -edge]);
}

function buttonMaterials(mesh: MeshWriter): MeshWriter {
    mesh.material(BUTTON_SIDE, BUTTON_SIDE_SHADE);
    mesh.material(BUTTON_LIGHT, BUTTON_LIGHT_SHADE, BUTTON_LIGHT_GLOW);
    mesh.material(BUTTON_DARK, BUTTON_DARK_SHADE);
    return mesh;
}

export function barsButtonMesh(): MeshWriter {
    const mesh = new MeshWriter("BarsButton"), width = 2 * PAD_EDGE / BUTTON_BARS;
    buttonSides(mesh);
    for (let bar = 0; bar < BUTTON_BARS; bar++) {
        const x0 = -PAD_EDGE + bar * width, x1 = x0 + width, material = bar % EVEN === FIRST ? BUTTON_LIGHT : BUTTON_DARK;
        mesh.facedQuad(material, UP, [x0, BUTTON_TOP, PAD_EDGE], [x1, BUTTON_TOP, PAD_EDGE], [x1, BUTTON_TOP, -PAD_EDGE], [x0, BUTTON_TOP, -PAD_EDGE]);
    }
    return buttonMaterials(mesh);
}

export function checksButtonMesh(): MeshWriter {
    const mesh = new MeshWriter("ChecksButton");
    buttonSides(mesh);
    checkerTop(mesh, BUTTON_CHECKS, BUTTON_TOP, checkered(BUTTON_LIGHT, BUTTON_DARK));
    return buttonMaterials(mesh);
}

function addGateCell(mesh: MeshWriter, material: string, x0: number, x1: number, y0: number, y1: number): void {
    mesh.flatQuad(material, [x0, y0, GATE_LOW], [x0, y1, GATE_LOW], [x1, y1, GATE_LOW], [x1, y0, GATE_LOW]);
    mesh.flatQuad(material, [x1, y0, GATE_HIGH], [x1, y1, GATE_HIGH], [x0, y1, GATE_HIGH], [x0, y0, GATE_HIGH]);
}

export function checksGateMesh(): MeshWriter {
    const mesh = new MeshWriter("ChecksGate"), materialOf = checkered(GATE_LIGHT, GATE_DARK);
    const width = (GATE_HIGH - GATE_LOW) / GATE_CHECK_COLUMNS, height = (GATE_HIGH - GATE_LOW) / GATE_CHECK_ROWS;
    for (let column = 0; column < GATE_CHECK_COLUMNS; column++) {
        const x0 = GATE_LOW + column * width, x1 = x0 + width;
        mesh.flatQuad(materialOf(column, GATE_CHECK_ROWS), [x0, GATE_HIGH, GATE_HIGH], [x1, GATE_HIGH, GATE_HIGH], [x1, GATE_HIGH, GATE_LOW], [x0, GATE_HIGH, GATE_LOW]);
        for (let row = 0; row < GATE_CHECK_ROWS; row++) addGateCell(mesh, materialOf(column, row), x0, x1, GATE_LOW + row * height, GATE_LOW + (row + 1) * height);
    }
    mesh.flatQuad(GATE_LIGHT, [GATE_LOW, GATE_LOW, GATE_HIGH], [GATE_LOW, GATE_HIGH, GATE_HIGH], [GATE_LOW, GATE_HIGH, GATE_LOW], [GATE_LOW, GATE_LOW, GATE_LOW]);
    mesh.flatQuad(GATE_LIGHT, [GATE_HIGH, GATE_LOW, GATE_LOW], [GATE_HIGH, GATE_HIGH, GATE_LOW], [GATE_HIGH, GATE_HIGH, GATE_HIGH], [GATE_HIGH, GATE_LOW, GATE_HIGH]);
    mesh.material(GATE_LIGHT, GATE_LIGHT_SHADE, GATE_LIGHT_GLOW);
    mesh.material(GATE_DARK, GATE_DARK_SHADE);
    return mesh;
}
