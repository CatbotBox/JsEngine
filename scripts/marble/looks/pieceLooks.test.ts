import {describe, expect, test} from "@jsengine/engine/testing";
import type {PaintedMesh} from "../paintedMesh";
import {beltArrowMesh, beltRibMesh} from "./beltLook";
import {bumperBodyMesh, bumperCapMesh} from "./bumperLook";
import {barsCellMesh, checksCellMesh, gatePostMesh} from "./gateLook";
import {jumpSocketLookMesh} from "./jumpLook";
import {boostPlateMesh, checkpointEmblemMesh, chevronMesh, padPlateMesh, startEmblemMesh} from "./padLooks";
import {diagonalStripes} from "./stripes";
import {armEndMesh, armStripeMesh} from "./sweeperLook";
import {switchHousingMesh} from "./switchLook";
import {trimBarMesh, trimCornerMesh} from "./trimParts";

const FLAT_RELIEF_UNITS = 0.031;
const BUMPER_RADIUS_UNITS = 0.45;
const DIGITS = 3;
const AXES = {x: 0, y: 1, z: 2} as const;

function pointsOf(mesh: PaintedMesh): number[][] {
    return mesh.objText("looks.mtl").split("\n").filter(line => line.startsWith("v ")).map(line => line.split(" ").slice(1).map(Number));
}

function reachOf(mesh: PaintedMesh, axis: keyof typeof AXES): number {
    return Math.max(...pointsOf(mesh).map(point => Math.abs(point[AXES[axis]])));
}

function areaOf(outline: readonly (readonly [number, number])[]): number {
    return Math.abs(outline.reduce((sum, [x, z], index) => {
        const [nextX, nextZ] = outline[(index + 1) % outline.length];
        return sum + x * nextZ - nextX * z;
    }, 0)) / 2;
}

describe("piece looks", () => {
    for (const mesh of [trimBarMesh(), trimCornerMesh(), boostPlateMesh(), chevronMesh(), padPlateMesh(), startEmblemMesh(), checkpointEmblemMesh(), jumpSocketLookMesh(), switchHousingMesh(), beltRibMesh(), beltArrowMesh()]) {
        test(`the marble rolls over a ${mesh.name} without a visible step`, () => {
            expect(Math.max(...pointsOf(mesh).map(point => point[AXES.y]))).toBeLessThan(FLAT_RELIEF_UNITS);
        });
    }

    test("the bumper is as wide as the round shape the marble hits", () => {
        expect(reachOf(bumperBodyMesh(), "x")).toBeCloseTo(1, DIGITS);
        expect(reachOf(bumperCapMesh(), "x")).toBeCloseTo(BUMPER_RADIUS_UNITS, DIGITS);
    });

    test("gate parts and sweeper parts fill the box the marble hits", () => {
        for (const mesh of [barsCellMesh(), checksCellMesh(), gatePostMesh()]) {
            expect(reachOf(mesh, "y")).toBeCloseTo(0.4, DIGITS);
            expect(reachOf(mesh, "z")).toBeCloseTo(0.2, DIGITS);
        }
        for (const mesh of [armStripeMesh(), armEndMesh()]) expect(reachOf(mesh, "z")).toBeCloseTo(0.2, DIGITS);
    });

    test("diagonal stripes cover their cell once, half in each colour", () => {
        const share = (first: boolean) => diagonalStripes().filter(stripe => stripe.first === first).reduce((sum, {outline}) => sum + areaOf(outline), 0);
        expect(share(true)).toBeCloseTo(0.5, DIGITS);
        expect(share(false)).toBeCloseTo(0.5, DIGITS);
    });
});
