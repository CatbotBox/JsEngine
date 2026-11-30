import {describe, expect, test} from "../../testing/harness";
import {DEFAULT_FRICTION, NO_BOUNCE} from "../physicsBody";
import {INERTIA_STRIDE} from "./bodyInertia";
import {SolverBodies} from "./solverBodies";

const SMALL_SLOT_END = 3, LARGE_SLOT_END = 600;
const MOVED_FRICTION = 0.2, MOVED_RESTITUTION = 0.7, INVERSE_MASS = 0.5;

describe("SolverBodies", () => {
    test("reset makes every slot below slotEnd a still, immovable body with the default material and no flags", () => {
        const bodies = new SolverBodies();
        bodies.reset(SMALL_SLOT_END);
        bodies.setMaterial(1, MOVED_FRICTION, MOVED_RESTITUTION);
        bodies.setVelocity(1, 1, 2, 3);
        bodies.setAngularVelocity(1, 4, 5, 6);
        bodies.setOrigin(1, 7, 8, 9);
        bodies.originArmX[1] = 10;
        bodies.inverseInertia.fill(1, INERTIA_STRIDE, 2 * INERTIA_STRIDE);
        bodies.makeDynamic(1, INVERSE_MASS);
        bodies.markTrigger(2);
        bodies.markTouching(0);
        expect([bodies.isDynamic(1), bodies.isTrigger(2), bodies.isTouching(0), bodies.isDynamic(0), bodies.isTrigger(1)]).toEqual([true, true, true, false, false]);
        bodies.reset(LARGE_SLOT_END);
        expect(bodies.capacity).toBeGreaterThan(LARGE_SLOT_END - 1);
        for (const slot of [1, LARGE_SLOT_END - 1]) {
            expect([bodies.friction[slot], bodies.restitution[slot], bodies.inverseMass[slot], bodies.velocityY[slot], bodies.angularZ[slot], bodies.centreX[slot], bodies.originArmX[slot]])
                .toEqual([DEFAULT_FRICTION, NO_BOUNCE, 0, 0, 0, 0, 0]);
            expect([bodies.isDynamic(slot), bodies.isTrigger(slot), bodies.isTouching(slot)]).toEqual([false, false, false]);
        }
        expect(Array.from(bodies.inverseInertia.subarray(0, LARGE_SLOT_END * INERTIA_STRIDE)).every(value => value === 0)).toBe(true);
    });
});
