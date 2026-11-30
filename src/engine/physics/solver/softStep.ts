import {Vec} from "../../math/types/vec";
import type {PhysicsSettings} from "../physicsSettings";
import {offsetAlong} from "./bodyDeltas";
import type {BodyDeltas} from "./bodyDeltas";
import {integrateDeltas, integrateVelocities} from "./bodyMotion";
import {solveNormalsAndFriction, storeImpulses, warmStart} from "./contactImpulses";
import {prepareContacts} from "./contactPrepare";
import {applyRestitution} from "./contactRestitution";
import {ANCHOR_A, ANCHOR_B, BASE_SEPARATION, POINT_FLOATS, X, Y, Z} from "./contactRows";
import type {ContactRows} from "./contactRows";
import {CoupledNormals} from "./coupledNormals";
import {Softness} from "./softness";
import type {SolverBodies} from "./solverBodies";
import type {SolverContacts} from "./solverContacts";
import type {SteppedSlots} from "./steppedSlots";

const BOX2D_V3_MAX_CONTACT_HERTZ_PER_SUBSTEP_RATE = 0.25;
const BOX2D_V3_STATIC_CONTACT_HERTZ_FACTOR = 2;
const MIN_SUBSTEPS = 1;
const TOUCHING_SEPARATION = 0;
const NO_BIAS = 0;
const FULL_MASS = 1;
const NO_IMPULSE_SCALE = 0;
const WITH_BIAS = true, WITHOUT_BIAS = false;

export class SoftStep {
    private readonly normals = new CoupledNormals();
    private readonly dynamicSoftness = new Softness();
    private readonly staticSoftness = new Softness();
    private substepSeconds = 0;
    private slopUnits = 0;
    private maxPushUnitsPerSecond = 0;

    public solve(contacts: SolverContacts, bodies: SolverBodies, deltas: BodyDeltas, rows: ContactRows, slots: SteppedSlots,
                 settings: PhysicsSettings, stepSeconds: number, planar: boolean): void {
        const substeps = Math.max(MIN_SUBSTEPS, Math.floor(settings.solverSubsteps)), h = stepSeconds / substeps, gravity = settings.gravityUnitsPerSecondSquared;
        const hertz = Math.min(settings.contactHertz, BOX2D_V3_MAX_CONTACT_HERTZ_PER_SUBSTEP_RATE / h);
        this.dynamicSoftness.set(hertz, settings.contactDampingRatio, h);
        this.staticSoftness.set(BOX2D_V3_STATIC_CONTACT_HERTZ_FACTOR * hertz, settings.contactDampingRatio, h);
        this.substepSeconds = h;
        this.slopUnits = settings.contactSlopUnits;
        this.maxPushUnitsPerSecond = settings.maxContactPushUnitsPerSecond;
        const hasContacts = contacts.count > 0, gx = Vec.x(gravity), gy = Vec.y(gravity), gz = Vec.z(gravity);
        if (hasContacts) {
            rows.ensureCapacity(contacts.manifolds);
            prepareContacts(contacts, bodies, rows, planar);
        }
        for (let k = 0; k < substeps; k++) {
            integrateVelocities(bodies, slots.stepped, slots.steppedCount, gx, gy, gz, h, planar);
            if (hasContacts) {
                warmStart(contacts, bodies, rows, planar);
                this.solveContacts(contacts, bodies, deltas, rows, planar, WITH_BIAS);
            }
            integrateDeltas(bodies, deltas, slots.moving, slots.movingCount, h);
            if (hasContacts) this.solveContacts(contacts, bodies, deltas, rows, planar, WITHOUT_BIAS);
        }
        if (!hasContacts) return;
        applyRestitution(contacts, bodies, rows, settings.restitutionThresholdUnitsPerSecond);
        storeImpulses(contacts, rows);
    }

    private solveContacts(contacts: SolverContacts, bodies: SolverBodies, deltas: BodyDeltas, rows: ContactRows, planar: boolean, useBias: boolean): void {
        for (let m = 0; m < contacts.count; m++) {
            this.writeBiases(contacts, bodies, deltas, rows, m, planar, useBias);
            solveNormalsAndFriction(contacts, bodies, rows, this.normals, m, planar);
        }
    }

    private writeBiases(contacts: SolverContacts, bodies: SolverBodies, deltas: BodyDeltas, contactRows: ContactRows, m: number, planar: boolean, useBias: boolean): void {
        const manifolds = contacts.manifolds, rows = contactRows.points, normals = this.normals;
        const a = contacts.bodyA[m], b = contacts.bodyB[m], bodyBDynamic = bodies.isDynamic(b), bodyBMoved = bodyBDynamic || bodies.moves(b, planar);
        const softness = bodyBDynamic ? this.dynamicSoftness : this.staticSoftness;
        const nx = manifolds.normalX[m], ny = manifolds.normalY[m], nz = manifolds.normalZ[m];
        const pax = deltas.positionX[a], pay = deltas.positionY[a], paz = deltas.positionZ[a];
        const qax = deltas.rotationX[a], qay = deltas.rotationY[a], qaz = deltas.rotationZ[a], qaw = deltas.rotationW[a];
        const pbx = deltas.positionX[b], pby = deltas.positionY[b], pbz = deltas.positionZ[b];
        const qbx = deltas.rotationX[b], qby = deltas.rotationY[b], qbz = deltas.rotationZ[b], qbw = deltas.rotationW[b];
        const first = manifolds.firstPoint[m], count = manifolds.pointCount[m];
        for (let i = 0; i < count; i++) {
            const o = (first + i) * POINT_FLOATS;
            let separation = rows[o + BASE_SEPARATION] + this.slopUnits
                - offsetAlong(pax, pay, paz, qax, qay, qaz, qaw, rows[o + ANCHOR_A + X], rows[o + ANCHOR_A + Y], rows[o + ANCHOR_A + Z], nx, ny, nz);
            if (bodyBMoved) separation += offsetAlong(pbx, pby, pbz, qbx, qby, qbz, qbw, rows[o + ANCHOR_B + X], rows[o + ANCHOR_B + Y], rows[o + ANCHOR_B + Z], nx, ny, nz);
            if (separation > TOUCHING_SEPARATION) {
                normals.bias[i] = separation / this.substepSeconds;
                normals.massScale[i] = FULL_MASS;
                normals.impulseScale[i] = NO_IMPULSE_SCALE;
            } else if (useBias) {
                normals.bias[i] = Math.max(softness.biasRate * separation, -this.maxPushUnitsPerSecond);
                normals.massScale[i] = softness.massScale;
                normals.impulseScale[i] = softness.impulseScale;
            } else {
                normals.bias[i] = NO_BIAS;
                normals.massScale[i] = FULL_MASS;
                normals.impulseScale[i] = NO_IMPULSE_SCALE;
            }
        }
    }
}
