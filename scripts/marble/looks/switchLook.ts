import {PaintedMesh} from "../paintedMesh";
import type {Paint} from "../paintedMesh";
import {block, inlay, rectangle} from "../shapes";
import {METAL} from "./paints";
import {addBolt} from "./trimParts";

const TINTS = {
    symbolLit: {color: "#f0f0f0", glow: 0.1},
    symbolUnlit: {color: "#343434"},
} satisfies Record<string, Paint>;
const HOUSING = {half: 0.6, height: 0.024, bevel: 0.025, frame: 0.05, channel: 0.115, bolt: 0.545, trimLift: 0.002};
const CAP = {half: 0.42, low: -0.04, top: 0.04, bevel: 0.025};
const SYMBOL = {y: 1.12, reach: 0.9, bars: 5, checks: 3};
const PIP = {long: 0.095, wide: 0.036};
const EVEN = 2;

export function switchHousingMesh(): PaintedMesh {
    const mesh = new PaintedMesh("SwitchHousing", METAL), {half, height, bevel, frame, channel, bolt} = HOUSING;
    const ring = (paint: string, y: number, outer: number, inner: number) => {
        for (const side of [-1, 1]) {
            inlay(mesh, paint, y, rectangle([-outer, Math.min(side * outer, side * inner)], [outer, Math.max(side * outer, side * inner)]));
            inlay(mesh, paint, y, rectangle([Math.min(side * outer, side * inner), -inner], [Math.max(side * outer, side * inner), inner]));
        }
    };
    block(mesh, {low: [-half, 0, -half], high: [half, height, half], bevel, top: "dark", side: "steelSide", edge: "steelEdge"});
    ring("steel", height + HOUSING.trimLift, half - bevel, half - bevel - frame);
    ring("well", height + HOUSING.trimLift / 2, half - bevel - frame, half - bevel - frame - channel);
    for (const x of [-bolt, bolt]) for (const z of [-bolt, bolt]) addBolt(mesh, x, z, height);
    return mesh;
}

export function switchCapMesh(): PaintedMesh {
    const mesh = new PaintedMesh("SwitchCap", METAL), {half, low, top, bevel} = CAP;
    block(mesh, {low: [-half, low, -half], high: [half, top, half], bevel, top: "dark", side: "dark", edge: "darkEdge"});
    return mesh;
}

export function barsSymbolMesh(): PaintedMesh {
    const mesh = new PaintedMesh("BarsSymbol", TINTS), {y, reach, bars} = SYMBOL, width = 2 * reach / bars;
    for (let bar = 0; bar < bars; bar++) inlay(mesh, bar % EVEN === 0 ? "symbolLit" : "symbolUnlit", y, rectangle([-reach + bar * width, -reach], [-reach + (bar + 1) * width, reach]));
    return mesh;
}

export function checksSymbolMesh(): PaintedMesh {
    const mesh = new PaintedMesh("ChecksSymbol", TINTS), {y, reach, checks} = SYMBOL, width = 2 * reach / checks;
    for (let column = 0; column < checks; column++) {
        for (let row = 0; row < checks; row++) {
            const x = -reach + column * width, z = -reach + row * width;
            inlay(mesh, (column + row) % EVEN === 0 ? "symbolLit" : "symbolUnlit", y, rectangle([x, z], [x + width, z + width]));
        }
    }
    return mesh;
}

export function countdownPipMesh(): PaintedMesh {
    const mesh = new PaintedMesh("CountdownPip", TINTS);
    inlay(mesh, "symbolLit", 0, rectangle([-PIP.long, -PIP.wide], [PIP.long, PIP.wide]));
    return mesh;
}
