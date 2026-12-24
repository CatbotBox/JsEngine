import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../../datatypes/aabb";
import {collidePartsInto} from "../contacts/collideParts";
import type {OwnerPartTrees} from "../ownerPartTrees";
import type {OwnerSnapshot} from "../ownerSnapshot";
import {aabbOverlapsAabb} from "../shapes/aabb";
import type {SolverContacts} from "./solverContacts";
import {sortAscending} from "./sortAscending";

const SINGLE_PART = 1;
const GROWTH_FACTOR = 2;
const INITIAL_CANDIDATE_CAPACITY = 64;

export class OwnerContactFinder {
    public candidates: Int32Array = new Int32Array(INITIAL_CANDIDATE_CAPACITY);

    public sortedCandidatesOf(snapshot: OwnerSnapshot, slot: number): number {
        const bounds = snapshot.slots.bounds, o = slot * AABB_STRIDE, bvh = snapshot.bvh;
        const count = bvh.candidatesInAabb(bounds[o + AABB_MIN_X], bounds[o + AABB_MIN_Y], bounds[o + AABB_MIN_Z],
            bounds[o + AABB_MAX_X], bounds[o + AABB_MAX_Y], bounds[o + AABB_MAX_Z]);
        if (count > this.candidates.length) this.candidates = new Int32Array(Math.max(count, this.candidates.length * GROWTH_FACTOR));
        const candidates = this.candidates, found = bvh.candidates;
        for (let k = 0; k < count; k++) candidates[k] = found[k];
        sortAscending(candidates, count);
        return count;
    }

    public collide(snapshot: OwnerSnapshot, contacts: SolverContacts, a: number, b: number): boolean {
        const trees = snapshot.partTreesInUse, before = contacts.count;
        if (trees !== undefined && (trees.isTreeOwner(a) || trees.isTreeOwner(b))) this.collideTreeOwners(snapshot, contacts, trees, a, b);
        else this.collidePartLists(snapshot, contacts, a, b);
        return contacts.count > before;
    }

    private collideTreeOwners(snapshot: OwnerSnapshot, contacts: SolverContacts, trees: OwnerPartTrees, a: number, b: number): void {
        const parts = snapshot.parts, slots = snapshot.slots, byOwner = parts.byOwner, partBounds = parts.bounds;
        const firstA = slots.firstPart[a], firstB = slots.firstPart[b], countB = slots.partCount[b];
        const checkUnionOfB = countB > SINGLE_PART, unionOfB = b * AABB_STRIDE, treeOfA = trees.isTreeOwner(a), treeOfB = trees.isTreeOwner(b);
        const outer = trees.outerOrdinals, inner = trees.innerOrdinals;
        const candidatesOfA = treeOfA ? trees.ordinalsInAabb(a, slots.bounds, unionOfB, outer) : slots.partCount[a];
        if (treeOfA) sortAscending(outer, candidatesOfA);
        for (let k = 0; k < candidatesOfA; k++) {
            const ordinalA = treeOfA ? outer[k] : k, partA = byOwner[firstA + ordinalA], boundsA = partA * AABB_STRIDE;
            if (checkUnionOfB && !aabbOverlapsAabb(partBounds, boundsA, slots.bounds, unionOfB)) continue;
            if (!treeOfB) {
                for (let ordinalB = 0; ordinalB < countB; ordinalB++) this.collideParts(snapshot, contacts, a, b, ordinalA, partA, ordinalB, byOwner[firstB + ordinalB]);
                continue;
            }
            const found = trees.ordinalsInAabb(b, partBounds, boundsA, inner);
            sortAscending(inner, found);
            for (let j = 0; j < found; j++) this.collideParts(snapshot, contacts, a, b, ordinalA, partA, inner[j], byOwner[firstB + inner[j]]);
        }
    }

    private collideParts(snapshot: OwnerSnapshot, contacts: SolverContacts, a: number, b: number, ordinalA: number, partA: number, ordinalB: number, partB: number): void {
        const parts = snapshot.parts;
        if (!aabbOverlapsAabb(parts.bounds, partA * AABB_STRIDE, parts.bounds, partB * AABB_STRIDE)) return;
        const manifolds = contacts.manifolds, first = manifolds.count;
        collidePartsInto(manifolds, parts, partA, parts, partB, snapshot.ignoreZ);
        for (let manifold = first; manifold < manifolds.count; manifold++) contacts.keyManifold(manifold, a, b, ordinalA, ordinalB);
    }

    private collidePartLists(snapshot: OwnerSnapshot, contacts: SolverContacts, a: number, b: number): void {
        const parts = snapshot.parts, slots = snapshot.slots, byOwner = parts.byOwner, partBounds = parts.bounds, manifolds = contacts.manifolds;
        const firstA = slots.firstPart[a], countA = slots.partCount[a], firstB = slots.firstPart[b], countB = slots.partCount[b];
        const checkUnionOfB = countB > SINGLE_PART, unionOfB = b * AABB_STRIDE, planar = snapshot.ignoreZ;
        for (let ordinalA = 0; ordinalA < countA; ordinalA++) {
            const partA = byOwner[firstA + ordinalA], boundsA = partA * AABB_STRIDE;
            if (checkUnionOfB && !aabbOverlapsAabb(partBounds, boundsA, slots.bounds, unionOfB)) continue;
            for (let ordinalB = 0; ordinalB < countB; ordinalB++) {
                const partB = byOwner[firstB + ordinalB];
                if (!aabbOverlapsAabb(partBounds, boundsA, partBounds, partB * AABB_STRIDE)) continue;
                const first = manifolds.count;
                collidePartsInto(manifolds, parts, partA, parts, partB, planar);
                for (let manifold = first; manifold < manifolds.count; manifold++) contacts.keyManifold(manifold, a, b, ordinalA, ordinalB);
            }
        }
    }
}
