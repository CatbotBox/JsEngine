import {System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, InterpolatedGhost, LagCompensatedPosition, lagCompensatedPositionOf, PredictedSimulationGroup, PredictionTick} from "@jsengine/engine/network";
import {AABBCollider} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../generated/resources";
import {ArenaBlocks, NO_BLOCK} from "./arenaBlocks";
import {Crate, EXPIRED, isAlive, isExpired, isProtectedAt, Shell, Tank} from "./components";
import {isConnectedClient} from "./session";
import {ShellContacts} from "./shellContacts";
import {TankWeaponSystem} from "./tankWeaponSystem";
import {isShieldedAt} from "./powerUps/powerUps";

const NO_TARGET = -1;
const NO_CREDITS = 0;
const NO_HITS_LEFT = 0;
const ONE_HIT = 1;
const SHIELD_HIT = 1;
const NO_SHIELD_HIT = 0;
const NO_GAP = 0;
const NO_LENGTH = 0;
const NO_DIRECTION = 0;
const TANK_TARGET = true;
const CRATE_TARGET = false;
const TEAMLESS_TARGET = Number.NaN;
const FLIGHT_ROWS = {read: {owner: GhostOwner}, write: {shell: Shell, position: LocalPosition}};
const TANK_TARGET_ROWS = {read: {tank: Tank, collider: AABBCollider}};
const CRATE_TARGET_ROWS = {read: {crate: Crate, collider: AABBCollider}};
const CREDIT_ROWS = {read: {owner: GhostOwner}, write: {tank: Tank}};
const WITH_ENTITIES = {includeEntity: true} as const;

function circleTouchesBox(dx: number, dy: number, halfX: number, halfY: number, radius: number): boolean {
    const gapX = Math.max(Math.abs(dx) - halfX, NO_GAP), gapY = Math.max(Math.abs(dy) - halfY, NO_GAP);
    return gapX * gapX + gapY * gapY < radius * radius;
}

function countOf(values: readonly number[], value: number): number {
    let count = NO_CREDITS;
    for (let i = 0; i < values.length; i++) if (values[i] === value) count++;
    return count;
}

export class ShellFlightSystem extends System {
    private _shells = this.createEntityQuery([Shell, LocalPosition, GhostOwner], [InterpolatedGhost]);
    private _tanks = this.createEntityQuery([Tank, GhostOwner, AABBCollider, LocalPosition]);
    private _crates = this.createEntityQuery([Crate, AABBCollider, LocalPosition]);
    private _creditedTanks = this.createEntityQuery([Tank, GhostOwner], [InterpolatedGhost]);
    private readonly _targets: Entity[] = [];
    private readonly _targetIsTank: boolean[] = [];
    private readonly _targetTeams: number[] = [];
    private readonly _targetHitsLeft: number[] = [];
    private readonly _targetHalfXs: number[] = [];
    private readonly _targetHalfYs: number[] = [];
    private readonly _creditedOwners: number[] = [];
    private readonly _radiusUnitsByKind: number[] = [];
    private readonly _seen = new LagCompensatedPosition();
    private _blocks!: ArenaBlocks;
    private _config!: TanksConfig;
    private _contactsOrNone: ShellContacts | undefined;
    private _tick = 0;
    private _radiusUnits = 0;

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TankWeaponSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._shells);
        this._blocks = this.world.resources.getOrCreate(ArenaBlocks);
    }

    onUpdate(): void {
        const resources = this.world.resources, config = this._config = resources.get(TanksConfig), prediction = resources.get(PredictionTick);
        this._tick = prediction.tick;
        this.measureShellKinds(config);
        this._contactsOrNone = prediction.isResimulating || isConnectedClient(this.world) ? undefined : resources.tryGet(ShellContacts);
        this._creditedOwners.length = 0;
        this.gatherTargets();
        this._shells.stream(FLIGHT_ROWS).consume(({owner, shell, position}) => this.fly(owner.connectionId, shell, position));
        if (this._creditedOwners.length > NO_CREDITS) this._creditedTanks.stream(CREDIT_ROWS).consume(({owner, tank}) => this.credit(owner.connectionId, tank));
    }

    private measureShellKinds(config: TanksConfig): void {
        const kinds = config.tankKinds, radii = this._radiusUnitsByKind;
        radii.length = kinds.length;
        for (let kind = 0; kind < kinds.length; kind++) radii[kind] = config.shell.radiusUnits * kinds[kind].shellRadiusMultiplier;
    }

    private gatherTargets(): void {
        this._targets.length = this._targetIsTank.length = this._targetTeams.length = this._targetHitsLeft.length = this._targetHalfXs.length = this._targetHalfYs.length = 0;
        this._tanks.stream(TANK_TARGET_ROWS, WITH_ENTITIES).consume(({entity, tank, collider}) => {
            if (isAlive(tank) && !isProtectedAt(tank, this._tick)) this.addTarget(entity, TANK_TARGET, tank.team, this.hitsToDestroy(tank), collider);
        });
        this._crates.stream(CRATE_TARGET_ROWS, WITH_ENTITIES).consume(({entity, crate, collider}) => {
            if (crate.hitPoints > NO_HITS_LEFT) this.addTarget(entity, CRATE_TARGET, TEAMLESS_TARGET, crate.hitPoints, collider);
        });
    }

    private hitsToDestroy(tank: Readonly<Tank>): number {
        return Math.max(ONE_HIT, tank.hitPoints) + (isShieldedAt(this._config, tank, this._tick) ? SHIELD_HIT : NO_SHIELD_HIT);
    }

    private addTarget(entity: Entity, isTank: boolean, team: number, hitsLeft: number, collider: Readonly<AABBCollider>): void {
        this._targets.push(entity);
        this._targetIsTank.push(isTank);
        this._targetTeams.push(team);
        this._targetHitsLeft.push(hitsLeft);
        this._targetHalfXs.push(collider.halfExtentX);
        this._targetHalfYs.push(collider.halfExtentY);
    }

    private fly(ownerId: number, shell: Shell, position: LocalPosition): typeof Unchanged | undefined {
        if (isExpired(shell)) return Unchanged;
        if (this._tick >= shell.expiryTick) {
            shell.expiryTick = EXPIRED;
            return undefined;
        }
        this._radiusUnits = this._radiusUnitsByKind[shell.kind] ?? this._config.shell.radiusUnits;
        this.step(shell, position);
        if (!isExpired(shell)) this.hitTouchedTarget(ownerId, shell, position.x, position.y);
        return undefined;
    }

    private step(shell: Shell, position: LocalPosition): void {
        const blocks = this._blocks, radius = this._radiusUnits, x = position.x + shell.stepXUnits, y = position.y + shell.stepYUnits;
        if (blocks.blockOverlapping(x, y, radius, radius) === NO_BLOCK) {
            position.x = x;
            position.y = y;
            return;
        }
        const blockedInX = blocks.blockOverlapping(x, position.y, radius, radius) !== NO_BLOCK;
        const blockedInY = blocks.blockOverlapping(position.x, y, radius, radius) !== NO_BLOCK;
        if (blockedInX || !blockedInY) shell.stepXUnits = -shell.stepXUnits;
        if (blockedInY || !blockedInX) shell.stepYUnits = -shell.stepYUnits;
        shell.wallHits++;
        if (shell.wallHits > shell.wallBounces) shell.expiryTick = EXPIRED;
    }

    private hitTouchedTarget(ownerId: number, shell: Shell, x: number, y: number): void {
        const target = this.nearestTouchedTarget(ownerId, shell.team, x, y);
        if (target === NO_TARGET) return;
        shell.expiryTick = EXPIRED;
        this._targetHitsLeft[target]--;
        if (this._targetIsTank[target] && this._targetHitsLeft[target] === NO_HITS_LEFT) this._creditedOwners.push(ownerId);
        const length = Math.hypot(shell.stepXUnits, shell.stepYUnits);
        this._contactsOrNone?.record(this._targets[target],
            length > NO_LENGTH ? shell.stepXUnits / length : NO_DIRECTION,
            length > NO_LENGTH ? shell.stepYUnits / length : NO_DIRECTION, shell.team);
    }

    private nearestTouchedTarget(ownerId: number, team: number, x: number, y: number): number {
        const seen = this._seen, radius = this._radiusUnits;
        let nearest = NO_TARGET, nearestDistanceSquared = Number.POSITIVE_INFINITY;
        for (let target = 0; target < this._targets.length; target++) {
            if (this._targetHitsLeft[target] === NO_HITS_LEFT || (this._targetIsTank[target] && this._targetTeams[target] === team)) continue;
            if (!lagCompensatedPositionOf(this.world, ownerId, this._targets[target], seen)) continue;
            const dx = x - seen.x, dy = y - seen.y;
            if (!circleTouchesBox(dx, dy, this._targetHalfXs[target], this._targetHalfYs[target], radius)) continue;
            const distanceSquared = dx * dx + dy * dy;
            if (distanceSquared >= nearestDistanceSquared) continue;
            nearest = target;
            nearestDistanceSquared = distanceSquared;
        }
        return nearest;
    }

    private credit(ownerId: number, tank: Tank): typeof Unchanged | undefined {
        const kills = countOf(this._creditedOwners, ownerId);
        if (kills === NO_CREDITS) return Unchanged;
        tank.kills += kills;
        return undefined;
    }
}
