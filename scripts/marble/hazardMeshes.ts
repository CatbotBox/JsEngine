import {MeshWriter} from "./meshWriter";

const LOW = -1;
const HIGH = 1;
const BOX_SPAN = HIGH - LOW;
const EVEN = 2;
const FIRST = 0;

const GATE_BARS = 9;
const GATE_BAR = "GateBar";
const GATE_GAP = "GateGap";
const GATE_BAR_SHADE = 1;
const GATE_GAP_SHADE = 0.55;
const GATE_BAR_GLOW = 0.15;

const SWEEPER_STRIPES = 10;
const SWEEPER_STRIPE = "SweeperStripe";
const SWEEPER_BAND = "SweeperBand";
const SWEEPER_STRIPE_SHADE = 1;
const SWEEPER_BAND_SHADE = 0.22;

type StripeMaterial = (stripe: number) => string;

function alternating(first: string, second: string): StripeMaterial {
    return stripe => stripe % EVEN === FIRST ? first : second;
}

function addStripe(mesh: MeshWriter, material: string, x0: number, x1: number): void {
    mesh.flatQuad(material, [x0, HIGH, HIGH], [x1, HIGH, HIGH], [x1, HIGH, LOW], [x0, HIGH, LOW]);
    mesh.flatQuad(material, [x0, LOW, LOW], [x0, HIGH, LOW], [x1, HIGH, LOW], [x1, LOW, LOW]);
    mesh.flatQuad(material, [x1, LOW, HIGH], [x1, HIGH, HIGH], [x0, HIGH, HIGH], [x0, LOW, HIGH]);
}

function addEnds(mesh: MeshWriter, firstMaterial: string, lastMaterial: string): void {
    mesh.flatQuad(firstMaterial, [LOW, LOW, HIGH], [LOW, HIGH, HIGH], [LOW, HIGH, LOW], [LOW, LOW, LOW]);
    mesh.flatQuad(lastMaterial, [HIGH, LOW, LOW], [HIGH, HIGH, LOW], [HIGH, HIGH, HIGH], [HIGH, LOW, HIGH]);
}

function stripedBox(name: string, stripes: number, materialOf: StripeMaterial): MeshWriter {
    const mesh = new MeshWriter(name), width = BOX_SPAN / stripes;
    for (let stripe = 0; stripe < stripes; stripe++) addStripe(mesh, materialOf(stripe), LOW + stripe * width, LOW + (stripe + 1) * width);
    addEnds(mesh, materialOf(FIRST), materialOf(stripes - 1));
    return mesh;
}

export function gateMesh(): MeshWriter {
    const mesh = stripedBox("Gate", GATE_BARS, alternating(GATE_BAR, GATE_GAP));
    mesh.material(GATE_BAR, GATE_BAR_SHADE, GATE_BAR_GLOW);
    mesh.material(GATE_GAP, GATE_GAP_SHADE);
    return mesh;
}

export function sweeperMesh(): MeshWriter {
    const mesh = stripedBox("Sweeper", SWEEPER_STRIPES, alternating(SWEEPER_STRIPE, SWEEPER_BAND));
    mesh.material(SWEEPER_STRIPE, SWEEPER_STRIPE_SHADE);
    mesh.material(SWEEPER_BAND, SWEEPER_BAND_SHADE);
    return mesh;
}
