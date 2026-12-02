import {describe, expect, test} from "../../testing/harness";
import {ContactManifolds, MAX_MANIFOLD_POINTS} from "./contactManifolds";

const MANY_MANIFOLDS = 300;
const FIRST = 0;

function fill(manifolds: ContactManifolds, count: number): void {
    for (let m = 0; m < count; m++) {
        manifolds.openManifold(m, -m, m * 2);
        for (let p = 0; p < MAX_MANIFOLD_POINTS; p++) manifolds.addPoint(m, p, m + p, m * p, m * MAX_MANIFOLD_POINTS + p);
    }
}

describe("ContactManifolds", () => {
    test("a manifold's points follow its first point, counted per manifold", () => {
        const manifolds = new ContactManifolds();
        const first = manifolds.openManifold(0, 1, 0);
        manifolds.addPoint(1, 2, 3, 0.5, 7);
        manifolds.addPoint(4, 5, 6, 0.25, 9);
        const second = manifolds.openManifold(1, 0, 0);
        manifolds.addPoint(7, 8, 9, 0, 11);
        expect([first, second, manifolds.count, manifolds.pointTotal]).toEqual([0, 1, 2, 3]);
        expect([manifolds.firstPoint[first], manifolds.pointCount[first], manifolds.firstPoint[second], manifolds.pointCount[second]]).toEqual([0, 2, 2, 1]);
        expect([manifolds.normalX[second], manifolds.normalY[second], manifolds.normalZ[second]]).toEqual([1, 0, 0]);
        expect([manifolds.pointX[1], manifolds.pointY[1], manifolds.pointZ[1], manifolds.depth[1], manifolds.feature[1]]).toEqual([4, 5, 6, 0.25, 9]);
    });

    test("growing past the initial capacity keeps every manifold and point", () => {
        const manifolds = new ContactManifolds();
        fill(manifolds, MANY_MANIFOLDS);
        expect(manifolds.count).toBe(MANY_MANIFOLDS);
        expect(manifolds.pointTotal).toBe(MANY_MANIFOLDS * MAX_MANIFOLD_POINTS);
        let mismatches = 0;
        for (let m = 0; m < MANY_MANIFOLDS; m++) {
            if (manifolds.normalX[m] !== m || manifolds.normalY[m] !== -m || manifolds.normalZ[m] !== m * 2) mismatches++;
            if (manifolds.firstPoint[m] !== m * MAX_MANIFOLD_POINTS || manifolds.pointCount[m] !== MAX_MANIFOLD_POINTS) mismatches++;
            for (let p = 0; p < MAX_MANIFOLD_POINTS; p++) {
                const point = m * MAX_MANIFOLD_POINTS + p;
                if (manifolds.pointX[point] !== m || manifolds.pointY[point] !== p || manifolds.pointZ[point] !== m + p) mismatches++;
                if (manifolds.depth[point] !== m * p || manifolds.feature[point] !== point) mismatches++;
            }
        }
        expect(mismatches).toBe(0);
    });

    test("clear starts the next tick empty without shrinking", () => {
        const manifolds = new ContactManifolds();
        fill(manifolds, MANY_MANIFOLDS);
        const capacity = manifolds.normalX.length;
        manifolds.clear();
        expect([manifolds.count, manifolds.pointTotal]).toEqual([0, 0]);
        expect(manifolds.openManifold(0, 0, 1)).toBe(FIRST);
        expect(manifolds.firstPoint[FIRST]).toBe(0);
        expect(manifolds.normalX.length).toBe(capacity);
    });
});
