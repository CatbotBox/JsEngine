import {lerpPackedRgb} from "../animation/tweenRgb";
import type {RandomSource} from "../math/randomSource";
import {Vec} from "../math/types/vec";
import type {ReadonlyVec3} from "../math/types/vec";
import {FULL_TURN_RAD, HALF, MS_PER_SECOND} from "../math/units";
import {Color} from "../rendering/color";
import {ParticleAim} from "./particleAim";
import type {ParticleForces, ParticleLayer, ParticleRange, ParticleStart} from "./particleEffect";

const X = 0, Y = 1, Z = 2, LAST_X = 3, LAST_Y = 4, LAST_Z = 5, SPEED_X = 6, SPEED_Y = 7, SPEED_Z = 8;
const AGE = 9, LIFETIME = 10, SCALE = 11, ANGLE = 12, SPIN = 13, COLOR = 14, FLOOR = 15, CLIP = 16;
const PARTICLE_FLOATS = 17;
const INITIAL_PARTICLES = 32;
const GROWTH_FACTOR = 2;
const JUST_BORN = 0;
const NEVER_LANDS = Number.POSITIVE_INFINITY;
const LANDED = Number.NEGATIVE_INFINITY;
const STILL = 0;
const FLAT = 0;
const UNTURNED = 0;
const ONLY_CLIP = 0;
const NO_BLEND = 0;
const ALONG_Z = 0.9;
const ANY_LENGTH = 1;

export interface ParticleSpot {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

export interface ParticleReport extends ParticleSpot {
    readonly scale: number;
}

export interface ParticleReports {
    readonly landings: ParticleReport[];
    readonly ends: ParticleReport[];
}

export interface ParticleBirth extends ParticleSpot {
    readonly count: number;
    readonly mostAlive: number;
    readonly color: Color | undefined;
    readonly direction: ReadonlyVec3 | undefined;
}

export class DrawnParticle {
    public x = 0;
    public y = 0;
    public z = 0;
    public life = 0;
    public scale = 0;
    public angle = 0;
    public color = Color.WHITE;
    public opacity = 0;
    public clip = ONLY_CLIP;
}

function pick(random: RandomSource, min: number, max: number): number {
    return min + (max - min) * random.next();
}

function pickIn(random: RandomSource, {min, max}: ParticleRange): number {
    return pick(random, min, max);
}

export class ParticleCrowd {
    private _values = new Float32Array(INITIAL_PARTICLES * PARTICLE_FLOATS);
    private _count = 0;
    private _firstBorn = 0;
    private readonly _way = {x: 0, y: 0, z: 0};

    public get count(): number {
        return this._count;
    }

    public give(layer: ParticleLayer, birth: ParticleBirth, random: RandomSource): void {
        const count = Math.min(birth.count, birth.mostAlive);
        this.makeRoom(count, birth.mostAlive);
        for (let index = 0; index < count; index++) this.giveOne(layer, birth, random, index / count);
    }

    public step(layer: ParticleLayer, seconds: number, reports: ParticleReports): void {
        const values = this._values, settled = this._firstBorn * PARTICLE_FLOATS, end = this._count * PARTICLE_FLOATS;
        const forces = layer.forces, gravity = forces?.gravityUnitsPerSecondSquared, kept = forces === undefined ? 1 : Math.exp(-forces.dragPerSecond * seconds);
        const fallX = gravity === undefined ? 0 : Vec.x(gravity) * seconds, fallY = gravity === undefined ? 0 : Vec.y(gravity) * seconds, fallZ = gravity === undefined ? 0 : Vec.z(gravity) * seconds;
        let to = 0;
        for (let at = 0; at < settled; at += PARTICLE_FLOATS) {
            const age = values[at + AGE] + seconds;
            if (age >= values[at + LIFETIME]) {
                if (layer.reports) reports.ends.push(this.reportOf(at));
                continue;
            }
            if (to !== at) for (let part = 0; part < PARTICLE_FLOATS; part++) values[to + part] = values[at + part];
            values[to + AGE] = age;
            values[to + LAST_X] = values[to + X];
            values[to + LAST_Y] = values[to + Y];
            values[to + LAST_Z] = values[to + Z];
            if (values[to + FLOOR] !== LANDED) {
                const speedX = values[to + SPEED_X] + fallX, speedY = values[to + SPEED_Y] + fallY, speedZ = values[to + SPEED_Z] + fallZ;
                values[to + X] += speedX * seconds;
                values[to + Y] += speedY * seconds;
                values[to + Z] += speedZ * seconds;
                values[to + SPEED_X] = speedX * kept;
                values[to + SPEED_Y] = speedY * kept;
                values[to + SPEED_Z] = speedZ * kept;
                values[to + ANGLE] += values[to + SPIN] * seconds;
                if (forces !== undefined && values[to + FLOOR] !== NEVER_LANDS && this.landsAt(to, forces) && layer.reports) reports.landings.push(this.reportOf(to));
            }
            to += PARTICLE_FLOATS;
        }
        if (to !== settled) values.copyWithin(to, settled, end);
        this._count = this._firstBorn = (to + end - settled) / PARTICLE_FLOATS;
    }

    public drawnInto(out: DrawnParticle, layer: ParticleLayer, index: number, stepsBack: number, stepSeconds: number): boolean {
        const values = this._values, at = index * PARTICLE_FLOATS, age = values[at + AGE], endColor = layer.endColor;
        const secondsBack = Math.min(age, stepsBack * stepSeconds), back = stepSeconds > STILL ? secondsBack / stepSeconds : NO_BLEND;
        const life = (age - secondsBack) / values[at + LIFETIME];
        out.x = values[at + X] + (values[at + LAST_X] - values[at + X]) * back;
        out.y = values[at + Y] + (values[at + LAST_Y] - values[at + Y]) * back;
        out.z = values[at + Z] + (values[at + LAST_Z] - values[at + Z]) * back;
        out.life = life;
        out.scale = values[at + SCALE] * (layer.scaleOverLife?.evaluate(life) ?? 1);
        out.angle = values[at + ANGLE] - values[at + SPIN] * secondsBack;
        const color = values[at + COLOR] as Color;
        out.color = endColor === undefined ? color : lerpPackedRgb(color, endColor.color, life * endColor.fraction);
        out.opacity = layer.opacity * (layer.opacityOverLife?.evaluate(life) ?? 1);
        out.clip = values[at + CLIP];
        return out.scale > 0 && out.opacity > 0;
    }

    private reportOf(at: number): ParticleReport {
        const values = this._values;
        return {x: values[at + X], y: values[at + Y], z: values[at + Z], scale: values[at + SCALE]};
    }

    private makeRoom(count: number, mostAlive: number): void {
        const surplus = Math.min(this._count, this._count + count - mostAlive);
        if (surplus > 0) {
            this._values.copyWithin(0, surplus * PARTICLE_FLOATS, this._count * PARTICLE_FLOATS);
            this._count -= surplus;
            this._firstBorn = Math.max(0, this._firstBorn - surplus);
        }
        const needed = (this._count + count) * PARTICLE_FLOATS;
        if (needed <= this._values.length) return;
        const values = new Float32Array(Math.max(needed, this._values.length * GROWTH_FACTOR));
        values.set(this._values);
        this._values = values;
    }

    private giveOne(layer: ParticleLayer, birth: ParticleBirth, random: RandomSource, share: number): void {
        const values = this._values, at = this._count++ * PARTICLE_FLOATS, {offsetUnits: offset, start, forces, turn, colors} = layer, way = this._way, clips = layer.frames?.clips.length ?? ONLY_CLIP;
        values[at + X] = birth.x + Vec.x(offset);
        values[at + Y] = birth.y + Vec.y(offset);
        values[at + Z] = birth.z + Vec.z(offset);
        values[at + SPEED_X] = values[at + SPEED_Y] = values[at + SPEED_Z] = STILL;
        if (start !== undefined) this.sendOff(at, start, birth.direction ?? start.direction, random, share);
        values[at + LAST_X] = values[at + X];
        values[at + LAST_Y] = values[at + Y];
        values[at + LAST_Z] = values[at + Z];
        values[at + AGE] = JUST_BORN;
        values[at + LIFETIME] = pickIn(random, layer.lifetimeMs) / MS_PER_SECOND;
        values[at + SCALE] = pickIn(random, layer.scale);
        values[at + ANGLE] = turn === undefined ? UNTURNED : pickIn(random, turn.angleRad) + (turn.alongFlight && start !== undefined ? Math.atan2(way.y, way.x) : UNTURNED);
        values[at + SPIN] = turn === undefined ? STILL : pickIn(random, turn.spinRadiansPerSecond);
        values[at + COLOR] = colors.length > 0 ? colors[Math.floor(random.next() * colors.length)] : birth.color ?? Color.WHITE;
        values[at + FLOOR] = forces?.landsBelowUnits === undefined ? NEVER_LANDS : this.fallenUnits(at, forces.gravityUnitsPerSecondSquared) + forces.landsBelowUnits;
        values[at + CLIP] = clips > 1 ? Math.floor(random.next() * clips) : ONLY_CLIP;
    }

    private sendOff(at: number, start: ParticleStart, direction: ReadonlyVec3, random: RandomSource, share: number): void {
        const values = this._values, way = this._way, box = start.boxUnits, slow = start.minDriftUnitsPerSecond, fast = start.maxDriftUnitsPerSecond;
        this.chooseWay(start, direction, random, share);
        const speed = pickIn(random, start.speedUnitsPerSecond), out = pickIn(random, start.radiusUnits);
        values[at + X] += way.x * out + pick(random, -Vec.x(box), Vec.x(box));
        values[at + Y] += way.y * out + pick(random, -Vec.y(box), Vec.y(box));
        values[at + Z] += way.z * out + pick(random, -Vec.z(box), Vec.z(box));
        values[at + SPEED_X] = way.x * speed + pick(random, Vec.x(slow), Vec.x(fast));
        values[at + SPEED_Y] = way.y * speed + pick(random, Vec.y(slow), Vec.y(fast));
        values[at + SPEED_Z] = way.z * speed + pick(random, Vec.z(slow), Vec.z(fast));
    }

    private chooseWay({aim, spreadRad, evenly}: ParticleStart, direction: ReadonlyVec3, random: RandomSource, share: number): void {
        const way = this._way, turn = evenly ? share : random.next(), x = Vec.x(direction), y = Vec.y(direction), z = Vec.z(direction);
        if (aim === ParticleAim.Fan) {
            const heading = Math.atan2(y, x) + spreadRad * (turn - HALF) / HALF;
            way.x = Math.cos(heading);
            way.y = Math.sin(heading);
            way.z = FLAT;
            return;
        }
        const length = Math.hypot(x, y, z) || ANY_LENGTH, axisX = x / length, axisY = y / length, axisZ = z / length;
        const along = aim === ParticleAim.Ring ? FLAT : pick(random, Math.cos(spreadRad), 1), across = Math.sqrt(1 - along * along);
        const helpX = Math.abs(axisZ) > ALONG_Z ? 1 : 0, helpZ = 1 - helpX;
        let sideX = axisY * helpZ, sideY = axisZ * helpX - axisX * helpZ, sideZ = -axisY * helpX;
        const sideLength = Math.hypot(sideX, sideY, sideZ) || ANY_LENGTH;
        sideX /= sideLength;
        sideY /= sideLength;
        sideZ /= sideLength;
        const right = Math.cos(turn * FULL_TURN_RAD) * across, up = Math.sin(turn * FULL_TURN_RAD) * across;
        way.x = axisX * along + sideX * right + (axisY * sideZ - axisZ * sideY) * up;
        way.y = axisY * along + sideY * right + (axisZ * sideX - axisX * sideZ) * up;
        way.z = axisZ * along + sideZ * right + (axisX * sideY - axisY * sideX) * up;
    }

    private fallenUnits(at: number, gravity: ReadonlyVec3): number {
        const values = this._values;
        return (values[at + X] * Vec.x(gravity) + values[at + Y] * Vec.y(gravity) + values[at + Z] * Vec.z(gravity)) / Vec.length(gravity);
    }

    private landsAt(at: number, {gravityUnitsPerSecondSquared: gravity}: ParticleForces): boolean {
        const values = this._values, tooFar = (this.fallenUnits(at, gravity) - values[at + FLOOR]) / Vec.length(gravity);
        if (!(tooFar >= 0)) return false;
        values[at + X] -= Vec.x(gravity) * tooFar;
        values[at + Y] -= Vec.y(gravity) * tooFar;
        values[at + Z] -= Vec.z(gravity) * tooFar;
        values[at + FLOOR] = LANDED;
        values[at + SPIN] = STILL;
        return true;
    }
}
