import {PaintedMesh} from "../paintedMesh";
import type {Paint} from "../paintedMesh";
import {inlay, turned} from "../shapes";
import type {Band} from "../shapes";
import {METAL} from "./paints";
import {addBolt} from "./trimParts";

const SEGMENTS = 24;
const HALF = 0.5;
const SOCKET = {rim: 0.75, crest: 0.71, inner: 0.62, height: 0.024, bolts: 8, bolt: 0.668, wellY: 0.002};
const TARGET_TINTS = {
    targetGlow: {color: "#ededed", glow: 0.12},
    targetDark: {color: "#2c3426"},
    targetLip: {color: "#7d8a72", gloss: 0.3},
} satisfies Record<string, Paint>;
const TARGET_RINGS: readonly (readonly [paint: string, inner: number, outer: number])[] = [["targetGlow", 0, 0.24], ["targetDark", 0.24, 0.46], ["targetGlow", 0.46, 0.68], ["targetDark", 0.68, 0.84], ["targetGlow", 0.84, 0.96]];
const LIP = {inner: 0.96, outer: 1, shoulder: 0.5};
const BELLOWS = {folds: 3, wide: 0.54, narrow: 0.42, segments: 16};
const BELLOWS_PAINTS = {fold: {color: "#93d94a", glow: 0.15}, shade: {color: "#3d5c22"}} satisfies Record<string, Paint>;
const LANDING = {ringInner: 0.74, dot: 0.2, tickNear: 0.44, tickHalf: 0.1};

export function jumpSocketLookMesh(): PaintedMesh {
    const mesh = new PaintedMesh("JumpSocketLook", METAL), {rim, crest, inner, height} = SOCKET;
    turned(mesh, SEGMENTS, [
        {paint: "well", inner: [0, SOCKET.wellY], outer: [inner, SOCKET.wellY]},
        {paint: "steel", inner: [inner, height], outer: [crest, height]},
        {paint: "steelEdge", inner: [crest, height], outer: [rim, 0]},
    ]);
    for (let bolt = 0; bolt < SOCKET.bolts; bolt++) {
        const azimuth = 2 * Math.PI * (bolt + HALF) / SOCKET.bolts;
        addBolt(mesh, SOCKET.bolt * Math.cos(azimuth), SOCKET.bolt * Math.sin(azimuth), height);
    }
    return mesh;
}

export function jumpTargetMesh(): PaintedMesh {
    const mesh = new PaintedMesh("JumpTarget", TARGET_TINTS);
    turned(mesh, SEGMENTS, [
        ...TARGET_RINGS.map(([paint, inner, outer]): Band => ({paint, inner: [inner, 1], outer: [outer, 1]})),
        {paint: "targetLip", inner: [LIP.inner, 1], outer: [LIP.outer, LIP.shoulder]},
        {paint: "targetLip", inner: [LIP.outer, LIP.shoulder], outer: [LIP.outer, -1]},
    ]);
    return mesh;
}

export function jumpBellowsMesh(): PaintedMesh {
    const mesh = new PaintedMesh("JumpBellows", BELLOWS_PAINTS), {folds, wide, narrow, segments} = BELLOWS;
    turned(mesh, segments, Array.from({length: folds}, (_, fold): Band[] => [
        {paint: "shade", inner: [wide, 1 - (fold + HALF) / folds], outer: [narrow, 1 - (fold + 1) / folds], innerNormal: [1, 0], outerNormal: [1, 0]},
        {paint: "fold", inner: [narrow, 1 - fold / folds], outer: [wide, 1 - (fold + HALF) / folds]},
    ]).flat());
    return mesh;
}

export function landingTargetMesh(): PaintedMesh {
    const mesh = new PaintedMesh("LandingTarget", {landingGlow: {color: "#ffffff", glow: 0.5}}), {ringInner, dot, tickNear, tickHalf} = LANDING;
    turned(mesh, SEGMENTS, [{paint: "landingGlow", inner: [ringInner, 0], outer: [1, 0]}, {paint: "landingGlow", inner: [0, 0], outer: [dot, 0]}]);
    for (const [x, z] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
        inlay(mesh, "landingGlow", 0, [[x * tickNear, z * tickNear], [x * ringInner - z * tickHalf, z * ringInner + x * tickHalf], [x * ringInner + z * tickHalf, z * ringInner - x * tickHalf]]);
    }
    return mesh;
}
