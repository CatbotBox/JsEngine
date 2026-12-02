import {MAX_MANIFOLD_POINT_PAIRS, MAX_MANIFOLD_POINTS} from "../contacts/contactManifolds";
import {IMPULSE, MASS, MOST_IMPULSE, NORMAL, POINT_FLOATS} from "./contactRows";
import type {ContactRows} from "./contactRows";

const NO_IMPULSE = 0;
const WHOLE = 1;
const MANIFOLD_NORMAL_PASSES = 8;
const SETTLED_CHANGE_RATIO = 1e-6;
const FIRST_POINT = 0, SECOND_POINT = 1, THIRD_POINT = 2, FOURTH_POINT = 3;
const TWO_POINTS = 2;
const FIRST_ROW = 0, SECOND_ROW = 4, THIRD_ROW = 8, FOURTH_ROW = 12;

export class CoupledNormals {
    public readonly bias = new Float64Array(MAX_MANIFOLD_POINTS);
    public readonly massScale = new Float64Array(MAX_MANIFOLD_POINTS);
    public readonly impulseScale = new Float64Array(MAX_MANIFOLD_POINTS);
    public readonly speeds = new Float64Array(MAX_MANIFOLD_POINTS);
    public readonly changes = new Float64Array(MAX_MANIFOLD_POINTS);
    private readonly impulses = new Float64Array(MAX_MANIFOLD_POINTS);
    private readonly startImpulses = new Float64Array(MAX_MANIFOLD_POINTS);
    private readonly scaledMasses = new Float64Array(MAX_MANIFOLD_POINTS);
    private readonly kept = new Float64Array(MAX_MANIFOLD_POINTS);

    public relax(contactRows: ContactRows, m: number, first: number, count: number): void {
        const rows = contactRows.points, start = m * MAX_MANIFOLD_POINT_PAIRS;
        for (let i = 0; i < count; i++) {
            const on = (first + i) * POINT_FLOATS + NORMAL;
            this.impulses[i] = this.startImpulses[i] = rows[on + IMPULSE];
            this.scaledMasses[i] = rows[on + MASS] * this.massScale[i];
            this.kept[i] = WHOLE - this.impulseScale[i];
        }
        if (count === MAX_MANIFOLD_POINTS) this.relaxFourPoints(contactRows.couplings, start);
        else if (count === TWO_POINTS) this.relaxTwoPoints(contactRows.couplings, start);
        else this.relaxAnyPoints(contactRows.couplings, start, count);
        for (let i = 0; i < count; i++) {
            const o = (first + i) * POINT_FLOATS, impulse = this.impulses[i];
            rows[o + NORMAL + IMPULSE] = impulse;
            if (impulse > rows[o + MOST_IMPULSE]) rows[o + MOST_IMPULSE] = impulse;
            this.changes[i] = impulse - this.startImpulses[i];
        }
    }

    private relaxAnyPoints(couplings: Float64Array, start: number, count: number): void {
        const speeds = this.speeds, impulses = this.impulses, scaledMasses = this.scaledMasses, kept = this.kept;
        for (let pass = 0; pass < MANIFOLD_NORMAL_PASSES; pass++) {
            let largestChange = NO_IMPULSE, largestImpulse = NO_IMPULSE;
            for (let i = 0; i < count; i++) {
                const old = impulses[i], next = Math.max(kept[i] * old - scaledMasses[i] * speeds[i], NO_IMPULSE), change = next - old;
                largestImpulse = Math.max(largestImpulse, next);
                if (change === NO_IMPULSE) continue;
                largestChange = Math.max(largestChange, Math.abs(change));
                impulses[i] = next;
                const column = start + i;
                for (let j = 0; j < count; j++) speeds[j] += couplings[column + j * MAX_MANIFOLD_POINTS] * change;
            }
            if (largestChange <= SETTLED_CHANGE_RATIO * largestImpulse) return;
        }
    }

    private relaxFourPoints(couplings: Float64Array, start: number): void {
        const scaledMasses = this.scaledMasses, kept = this.kept, speeds = this.speeds, impulses = this.impulses;
        const mass0 = scaledMasses[FIRST_POINT], mass1 = scaledMasses[SECOND_POINT], mass2 = scaledMasses[THIRD_POINT], mass3 = scaledMasses[FOURTH_POINT];
        const kept0 = kept[FIRST_POINT], kept1 = kept[SECOND_POINT], kept2 = kept[THIRD_POINT], kept3 = kept[FOURTH_POINT];
        const row0 = start + FIRST_ROW, row1 = start + SECOND_ROW, row2 = start + THIRD_ROW, row3 = start + FOURTH_ROW;
        const c00 = couplings[row0 + FIRST_POINT], c01 = couplings[row0 + SECOND_POINT], c02 = couplings[row0 + THIRD_POINT], c03 = couplings[row0 + FOURTH_POINT];
        const c10 = couplings[row1 + FIRST_POINT], c11 = couplings[row1 + SECOND_POINT], c12 = couplings[row1 + THIRD_POINT], c13 = couplings[row1 + FOURTH_POINT];
        const c20 = couplings[row2 + FIRST_POINT], c21 = couplings[row2 + SECOND_POINT], c22 = couplings[row2 + THIRD_POINT], c23 = couplings[row2 + FOURTH_POINT];
        const c30 = couplings[row3 + FIRST_POINT], c31 = couplings[row3 + SECOND_POINT], c32 = couplings[row3 + THIRD_POINT], c33 = couplings[row3 + FOURTH_POINT];
        let speed0 = speeds[FIRST_POINT], speed1 = speeds[SECOND_POINT], speed2 = speeds[THIRD_POINT], speed3 = speeds[FOURTH_POINT];
        let impulse0 = impulses[FIRST_POINT], impulse1 = impulses[SECOND_POINT], impulse2 = impulses[THIRD_POINT], impulse3 = impulses[FOURTH_POINT];
        for (let pass = 0; pass < MANIFOLD_NORMAL_PASSES; pass++) {
            let next = Math.max(kept0 * impulse0 - mass0 * speed0, NO_IMPULSE), change = next - impulse0, largestChange = Math.abs(change);
            if (change !== NO_IMPULSE) {
                impulse0 = next;
                speed0 += c00 * change;
                speed1 += c10 * change;
                speed2 += c20 * change;
                speed3 += c30 * change;
            }
            next = Math.max(kept1 * impulse1 - mass1 * speed1, NO_IMPULSE);
            change = next - impulse1;
            largestChange = Math.max(largestChange, Math.abs(change));
            if (change !== NO_IMPULSE) {
                impulse1 = next;
                speed0 += c01 * change;
                speed1 += c11 * change;
                speed2 += c21 * change;
                speed3 += c31 * change;
            }
            next = Math.max(kept2 * impulse2 - mass2 * speed2, NO_IMPULSE);
            change = next - impulse2;
            largestChange = Math.max(largestChange, Math.abs(change));
            if (change !== NO_IMPULSE) {
                impulse2 = next;
                speed0 += c02 * change;
                speed1 += c12 * change;
                speed2 += c22 * change;
                speed3 += c32 * change;
            }
            next = Math.max(kept3 * impulse3 - mass3 * speed3, NO_IMPULSE);
            change = next - impulse3;
            largestChange = Math.max(largestChange, Math.abs(change));
            if (change !== NO_IMPULSE) {
                impulse3 = next;
                speed0 += c03 * change;
                speed1 += c13 * change;
                speed2 += c23 * change;
                speed3 += c33 * change;
            }
            if (largestChange <= SETTLED_CHANGE_RATIO * Math.max(impulse0, impulse1, impulse2, impulse3)) break;
        }
        impulses[FIRST_POINT] = impulse0;
        impulses[SECOND_POINT] = impulse1;
        impulses[THIRD_POINT] = impulse2;
        impulses[FOURTH_POINT] = impulse3;
    }

    private relaxTwoPoints(couplings: Float64Array, start: number): void {
        const scaledMasses = this.scaledMasses, kept = this.kept, speeds = this.speeds, impulses = this.impulses;
        const mass0 = scaledMasses[FIRST_POINT], mass1 = scaledMasses[SECOND_POINT], kept0 = kept[FIRST_POINT], kept1 = kept[SECOND_POINT];
        const row0 = start + FIRST_ROW, row1 = start + SECOND_ROW;
        const c00 = couplings[row0 + FIRST_POINT], c01 = couplings[row0 + SECOND_POINT], c10 = couplings[row1 + FIRST_POINT], c11 = couplings[row1 + SECOND_POINT];
        let speed0 = speeds[FIRST_POINT], speed1 = speeds[SECOND_POINT], impulse0 = impulses[FIRST_POINT], impulse1 = impulses[SECOND_POINT];
        for (let pass = 0; pass < MANIFOLD_NORMAL_PASSES; pass++) {
            let next = Math.max(kept0 * impulse0 - mass0 * speed0, NO_IMPULSE), change = next - impulse0, largestChange = Math.abs(change);
            if (change !== NO_IMPULSE) {
                impulse0 = next;
                speed0 += c00 * change;
                speed1 += c10 * change;
            }
            next = Math.max(kept1 * impulse1 - mass1 * speed1, NO_IMPULSE);
            change = next - impulse1;
            largestChange = Math.max(largestChange, Math.abs(change));
            if (change !== NO_IMPULSE) {
                impulse1 = next;
                speed0 += c01 * change;
                speed1 += c11 * change;
            }
            if (largestChange <= SETTLED_CHANGE_RATIO * Math.max(impulse0, impulse1)) break;
        }
        impulses[FIRST_POINT] = impulse0;
        impulses[SECOND_POINT] = impulse1;
    }
}
