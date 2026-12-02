import {describe, expect, test} from "../../testing/harness";
import {SolverContacts, WARM_START_MATCH_UNITS} from "./solverContacts";

interface ManifoldSpec {
    readonly key: readonly [number, number, number, number];
    readonly features: readonly number[];
    readonly xs?: readonly number[];
}

const NORMAL_UP = 1;
const FRICTION_X_PER_IMPULSE = 0.5, FRICTION_Y_PER_IMPULSE = -0.25, FRICTION_Z_PER_IMPULSE = 2;
const MANY_MANIFOLDS = 300;
const NOT_CARRIED = [0, 0, 0, 0];
const NEAR_UNITS = WARM_START_MATCH_UNITS / 2, FAR_UNITS = WARM_START_MATCH_UNITS * 2;
const PAIR = [0, 1, 0, 0] as const;

function contactsOf(specs: readonly ManifoldSpec[]): SolverContacts {
    const contacts = new SolverContacts();
    for (const {key: [bodyA, bodyB, partA, partB], features, xs = features} of specs) {
        const manifold = contacts.manifolds.openManifold(0, NORMAL_UP, 0);
        features.forEach((feature, k) => contacts.manifolds.addPoint(xs[k], 0, 0, 0, feature));
        contacts.keyManifold(manifold, bodyA, bodyB, partA, partB);
    }
    return contacts;
}

function withImpulses(contacts: SolverContacts, impulses: readonly number[]): SolverContacts {
    contacts.warmStartFrom(new SolverContacts());
    impulses.forEach((impulse, point) => {
        contacts.normalImpulse[point] = impulse;
        contacts.frictionX[point] = impulse * FRICTION_X_PER_IMPULSE;
        contacts.frictionY[point] = impulse * FRICTION_Y_PER_IMPULSE;
        contacts.frictionZ[point] = impulse * FRICTION_Z_PER_IMPULSE;
    });
    return contacts;
}

function impulsesOf(contacts: SolverContacts): number[][] {
    return Array.from({length: contacts.manifolds.pointTotal}, (_, point) =>
        [contacts.normalImpulse[point], contacts.frictionX[point], contacts.frictionY[point], contacts.frictionZ[point]]);
}

function carried(impulse: number): number[] {
    return [impulse, impulse * FRICTION_X_PER_IMPULSE, impulse * FRICTION_Y_PER_IMPULSE, impulse * FRICTION_Z_PER_IMPULSE];
}

describe("SolverContacts.warmStartFrom", () => {
    test("it merge-walks the key-sorted lists: inserted manifolds start at zero, matched ones carry impulses by feature", () => {
        const previous = withImpulses(contactsOf([
            {key: [1, 0, 0, 0], features: [5, 6]},
            {key: [2, 1, 0, 0], features: [10, 11, 12, 13]},
            {key: [3, 0, 1, 0], features: [7]},
        ]), [1, 2, 3, 4, 5, 6, 7]);
        const current = contactsOf([
            {key: [0, 1, 0, 0], features: [5]},
            {key: [2, 1, 0, 0], features: [13, 99, 11]},
            {key: [3, 0, 0, 0], features: [7]},
            {key: [3, 0, 1, 0], features: [7]},
        ]);
        current.warmStartFrom(previous);
        expect(impulsesOf(current)).toEqual([NOT_CARRIED, carried(6), NOT_CARRIED, carried(4), NOT_CARRIED, carried(7)]);
    });

    test("a point whose feature changed carries the impulse of the nearest previous point within the match distance", () => {
        const previous = withImpulses(contactsOf([{key: PAIR, features: [1, 2], xs: [0, 1]}]), [3, 8]);
        const current = contactsOf([{key: PAIR, features: [9, 2], xs: [NEAR_UNITS, 1]}]);
        current.warmStartFrom(previous);
        expect(impulsesOf(current)).toEqual([carried(3), carried(8)]);
    });

    test("a feature match claims its previous point first, so a renamed point nearer to it takes the next nearest or nothing", () => {
        const previous = withImpulses(contactsOf([{key: PAIR, features: [1, 2], xs: [0, NEAR_UNITS]}]), [3, 8]);
        const current = contactsOf([{key: PAIR, features: [9, 1, 7], xs: [0, 0, 0]}]);
        current.warmStartFrom(previous);
        expect(impulsesOf(current)).toEqual([carried(8), carried(3), NOT_CARRIED]);
    });

    test("a renamed point farther than the match distance from every previous point starts at zero", () => {
        const previous = withImpulses(contactsOf([{key: PAIR, features: [1], xs: [0]}]), [3]);
        const current = contactsOf([{key: PAIR, features: [9], xs: [FAR_UNITS]}]);
        current.warmStartFrom(previous);
        expect(impulsesOf(current)).toEqual([NOT_CARRIED]);
    });

    test("an empty previous list starts every point at zero", () => {
        const current = contactsOf([{key: [0, 1, 0, 0], features: [1, 2]}]);
        current.normalImpulse.fill(9);
        current.warmStartFrom(new SolverContacts());
        expect(impulsesOf(current)).toEqual([NOT_CARRIED, NOT_CARRIED]);
    });

    test("keys and impulse storage grow past their first capacity", () => {
        const specs: ManifoldSpec[] = Array.from({length: MANY_MANIFOLDS}, (_, k) => ({key: [k, 0, 0, 0], features: [k]}));
        const previous = withImpulses(contactsOf(specs), specs.map((_, k) => k + 1));
        const current = contactsOf(specs);
        current.warmStartFrom(previous);
        expect(impulsesOf(current)).toEqual(specs.map((_, k) => carried(k + 1)));
    });
});
