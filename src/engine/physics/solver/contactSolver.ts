import type {Entity} from "../../core/entity";
import {grownInt32} from "../../datatypes/grownArrays";
import {NO_SLOT} from "../ownerSlots";
import type {OwnerSnapshot} from "../ownerSnapshot";
import type {PhysicsSettings} from "../physicsSettings";
import {BodyDeltas} from "./bodyDeltas";
import {BodySleep} from "./bodySleep";
import {ContactRows} from "./contactRows";
import {OwnerContactFinder} from "./ownerContactFinder";
import {SoftStep} from "./softStep";
import {SolverBodies} from "./solverBodies";
import {SolverContacts} from "./solverContacts";
import {SteppedSlots} from "./steppedSlots";

const NO_VERSION = -1;
const GROWTH_FACTOR = 2;
const INITIAL_LATE_PASS_CAPACITY = 64;
const BEFORE_PASSES = -1;
const MISSING_SNAPSHOT = "ContactSolver: call beginTick(snapshot) before finding or solving contacts";

export class ContactSolver {
    public readonly bodies = new SolverBodies();
    public readonly deltas = new BodyDeltas();
    public readonly sleep = new BodySleep(this.bodies);
    private current = new SolverContacts();
    private previous = new SolverContacts();
    private snapshotOrUndefined: OwnerSnapshot | undefined;
    private collectedVersion = NO_VERSION;
    private planar = false;
    private readonly finder = new OwnerContactFinder();
    private readonly rows = new ContactRows();
    private readonly slots = new SteppedSlots();
    private readonly softStep = new SoftStep();
    private latePasses: Int32Array = new Int32Array(INITIAL_LATE_PASS_CAPACITY);
    private latePassCount = 0;
    private passPosition = BEFORE_PASSES;

    public get contacts(): SolverContacts {
        return this.current;
    }

    public get steppedCount(): number {
        return this.slots.steppedCount;
    }

    public beginTick(snapshot: OwnerSnapshot): void {
        this.snapshotOrUndefined = snapshot;
        this.planar = snapshot.ignoreZ;
        this.bodies.reset(snapshot.slots.slotEnd);
        this.deltas.reset(snapshot.slots.slotEnd);
        this.slots.clear();
        this.sleep.beginTick(snapshot);
    }

    public findContacts(): void {
        const snapshot = this.requireSnapshot(), finished = this.previous;
        this.previous = this.current;
        this.current = finished;
        this.current.clear();
        if (snapshot.version !== this.collectedVersion + 1) this.previous.clear();
        this.collectedVersion = snapshot.version;
        const bodies = this.bodies;
        if (bodies.sleepingCount > 0) this.wakeSleepersTouchingChangedNonDynamics(snapshot);
        for (let slot = 0; slot < bodies.slotEnd; slot++) {
            if (!bodies.isPassDue(slot)) continue;
            this.passPosition = slot;
            this.collectOwnerContacts(snapshot, slot);
        }
        this.passPosition = bodies.slotEnd;
        for (let k = 0; k < this.latePassCount; k++) if (bodies.isPassDue(this.latePasses[k])) this.collectOwnerContacts(snapshot, this.latePasses[k]);
        this.latePassCount = 0;
        this.passPosition = BEFORE_PASSES;
        this.current.warmStartFrom(this.previous, bodies);
    }

    public solve(settings: PhysicsSettings, stepSeconds: number): void {
        this.requireSnapshot();
        this.slots.collect(this.bodies, this.planar);
        if (this.slots.steppedCount === 0) return;
        this.softStep.solve(this.current, this.bodies, this.deltas, this.rows, this.slots, settings, stepSeconds, this.planar);
    }

    public steppedSlotOf(entity: Entity): number {
        const slot = this.requireSnapshot().slots.slotOf(entity);
        return slot !== NO_SLOT && this.bodies.isStepped(slot) ? slot : NO_SLOT;
    }

    private requireSnapshot(): OwnerSnapshot {
        if (this.snapshotOrUndefined === undefined) throw new Error(MISSING_SNAPSHOT);
        return this.snapshotOrUndefined;
    }

    private collectOwnerContacts(snapshot: OwnerSnapshot, slot: number): void {
        const bodies = this.bodies, finder = this.finder, count = finder.sortedCandidatesOf(snapshot, slot), candidates = finder.candidates;
        bodies.markPassed(slot);
        for (let k = 0; k < count; k++) {
            const other = candidates[k];
            if (other === slot || bodies.isTrigger(other) || bodies.isPassed(other)) continue;
            if (!finder.collide(snapshot, this.current, slot, other)) continue;
            bodies.markTouching(slot);
            bodies.markTouching(other);
            if (bodies.isSleeping(other)) this.wakeIslandOf(other);
        }
    }

    private wakeSleepersTouchingChangedNonDynamics(snapshot: OwnerSnapshot): void {
        const bodies = this.bodies, planar = this.planar;
        for (let slot = 0; slot < bodies.slotEnd && bodies.sleepingCount > 0; slot++) {
            if (bodies.isDynamic(slot) || bodies.isTrigger(slot)) continue;
            if (!bodies.isNewOrMoved(slot) && !bodies.moves(slot, planar)) continue;
            this.wakeSleepersTouching(snapshot, slot);
        }
    }

    private wakeSleepersTouching(snapshot: OwnerSnapshot, nonDynamic: number): void {
        const bodies = this.bodies, finder = this.finder, count = finder.sortedCandidatesOf(snapshot, nonDynamic), candidates = finder.candidates;
        for (let k = 0; k < count; k++) {
            const other = candidates[k];
            if (!bodies.isSleepingSincePreviousTick(other)) continue;
            const touching = finder.collide(snapshot, this.current, nonDynamic, other);
            this.current.clear();
            if (touching) this.wakeIslandOf(other);
        }
    }

    private wakeIslandOf(slot: number): void {
        const sleep = this.sleep, firstWoken = sleep.wokenCount;
        sleep.wakeIslandOf(slot);
        for (let k = firstWoken; k < sleep.wokenCount; k++) {
            const woken = sleep.wokenSlots[k];
            if (woken < this.passPosition) this.queueLatePass(woken);
        }
    }

    private queueLatePass(slot: number): void {
        if (this.latePassCount === this.latePasses.length) {
            this.latePasses = grownInt32(this.latePasses, this.latePasses.length * GROWTH_FACTOR);
        }
        this.latePasses[this.latePassCount++] = slot;
    }
}
