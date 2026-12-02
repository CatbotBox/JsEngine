import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, Resource, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor, World} from "@jsengine/engine/core";
import {NetworkClient, NetworkServer, PredictedSimulationGroup} from "@jsengine/engine/network";
import {Lifetime} from "@jsengine/engine/motion";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import type {Int} from "@jsengine/engine/scene";
import {seededRandomOf} from "@jsengine/engine/math";
import {LocalPosition} from "@jsengine/engine/translation";
import {Bullet, NO_AUGMENT_CHOICE, Ship, ShipCommand, SwarmAugment, UNSEEN_COUNT} from "./components";
import {SwarmConfig, SwarmPhase, SwarmState} from "../generated/config";
import type {AugmentConfig} from "../generated/config";
import {isConnectedClient, presentsEffects, SWARM_CONFIG_FILE} from "./session";
import {spawnShipEffect} from "./effects";
import {SwarmGameFlowSystem} from "./gameFlow";
import {ScoreboardMirrorSystem, ScoreboardSystem} from "./scoreboard";
import {ShipCommandSystem} from "./ship";

const RAD_PER_DEGREE = Math.PI / 180;
const UNSCALED = 1;
const MIN_LIVES = 1;
const NOT_PICKED = 0;
const ONE_PICK = 1;
const NO_CHOICES = 0;
const NO_AUGMENT_GHOSTS = 0;
const NO_QUEUED_OFFERS = 0;
const NOT_COMPUTED_TICK = -1;
const BULLET_PREFAB_FIELD = "SwarmConfig.weapon.bullet";
const AUGMENT_PREFAB_FIELD = "SwarmConfig.coop.augment";
const PICK_BURST_FIELD = "SwarmConfig.effects.augmentPicked";
const PICK_ROWS = {write: {command: ShipCommand}};
const REFILL_ROWS = {write: {ship: Ship}};
const SHIP_ROWS = {read: {ship: Ship, position: LocalPosition}};
const BOARD_WRITE_ROWS = {write: {board: SwarmAugment}};
const BOARD_READ_ROWS = {read: {board: SwarmAugment}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class ShipLoadout extends Resource {
    public fireRateShotsPerSecond = 0;
    public bulletsPerShot: Int = 0;
    public fanSpacingRad = 0;
    public bulletDamage: Int = 0;
    public firesHeavyBullets = false;
    public bulletSpeedUnitsPerSecond = 0;
    public bulletLifetimeMs = 0;
    public aimJitterRad = 0;
    public rearShots: Int = 0;
    public magazineCapacity: Int = 0;
    public ricochetBounces: Int = 0;
    public homingTurnRadPerSecond = 0;
    public explosionRadiusUnits = 0;
    public needleStacks: Int = 0;
    public moveSpeedUnitsPerSecond = 0;
    public enemySpeedMultiplier = UNSCALED;
    public bombRadiusUnits = 0;
    public maxBombs: Int = 0;
    public bombEarnedEveryWaves: Int = 0;
    public maxLives: Int = 0;
    public readonly computedPicks: Int[] = [];
    public computedTick = NOT_COMPUTED_TICK;
}

export function picksOf(picks: readonly Int[], augment: number): number {
    return picks[augment] ?? NOT_PICKED;
}

export function augmentsOwned(picks: readonly Int[]): number {
    let owned = 0;
    for (const count of picks) owned += count;
    return owned;
}

function samePicks(a: readonly Int[], b: readonly Int[]): boolean {
    const length = Math.max(a.length, b.length);
    for (let i = 0; i < length; i++) if (picksOf(a, i) !== picksOf(b, i)) return false;
    return true;
}

function isOffered(choice: number): boolean {
    return choice !== NO_AUGMENT_CHOICE;
}

function sameChoices(shown: readonly Int[], offered: readonly Int[]): boolean {
    let next = 0;
    for (const choice of offered) {
        if (!isOffered(choice)) continue;
        if (shown[next] !== choice) return false;
        next++;
    }
    return next === shown.length;
}

function resetToBaseReturningBulletDamage(world: World, loadout: ShipLoadout, config: SwarmConfig): number {
    const {weapon, ship, bomb} = config;
    const template = world.resources.get(PrefabSpawner).templateOf(requirePrefab(weapon.bullet, BULLET_PREFAB_FIELD, SWARM_CONFIG_FILE));
    const bullet = template.rootComponentDefaults(Bullet), lifetime = template.rootComponentDefaults(Lifetime);
    if (bullet === undefined || lifetime === undefined) throw new Error(`${BULLET_PREFAB_FIELD} "${template.sourcePath}" needs Bullet and Lifetime on its root entity`);
    loadout.fireRateShotsPerSecond = weapon.fireRateShotsPerSecond;
    loadout.bulletsPerShot = weapon.bulletsPerShot;
    loadout.fanSpacingRad = weapon.fanSpacingDegrees * RAD_PER_DEGREE;
    loadout.bulletDamage = bullet.remainingDamage;
    loadout.bulletSpeedUnitsPerSecond = weapon.bulletSpeedUnitsPerSecond;
    loadout.bulletLifetimeMs = lifetime.durationMs;
    loadout.aimJitterRad = weapon.aimJitterDegrees * RAD_PER_DEGREE;
    loadout.rearShots = weapon.rearShots;
    loadout.magazineCapacity = weapon.magazine.capacity;
    loadout.ricochetBounces = weapon.ricochetBounces;
    loadout.homingTurnRadPerSecond = weapon.homingTurnDegreesPerSecond * RAD_PER_DEGREE;
    loadout.explosionRadiusUnits = weapon.explosionRadiusUnits;
    loadout.needleStacks = weapon.needleStacks;
    loadout.moveSpeedUnitsPerSecond = ship.speedUnitsPerSecond;
    loadout.enemySpeedMultiplier = UNSCALED;
    loadout.bombRadiusUnits = bomb.radiusUnits;
    loadout.maxBombs = bomb.maxBombs;
    loadout.bombEarnedEveryWaves = bomb.earnedEveryWaves;
    loadout.maxLives = ship.startLives;
    return bullet.remainingDamage;
}

function applyAugment(loadout: ShipLoadout, augment: AugmentConfig, picks: number): void {
    loadout.fireRateShotsPerSecond *= augment.fireRateMultiplier ** picks;
    loadout.bulletsPerShot += augment.bulletsPerShotAdded * picks;
    loadout.fanSpacingRad *= augment.fanSpacingMultiplier ** picks;
    loadout.bulletDamage += augment.bulletDamageAdded * picks;
    loadout.bulletSpeedUnitsPerSecond *= augment.bulletSpeedMultiplier ** picks;
    loadout.bulletLifetimeMs *= augment.bulletLifetimeMultiplier ** picks;
    loadout.aimJitterRad += augment.aimJitterDegreesAdded * RAD_PER_DEGREE * picks;
    loadout.rearShots += augment.rearShotsAdded * picks;
    loadout.magazineCapacity += augment.magazineCapacityAdded * picks;
    loadout.ricochetBounces += augment.ricochetBouncesAdded * picks;
    loadout.homingTurnRadPerSecond += augment.homingTurnDegreesPerSecondAdded * RAD_PER_DEGREE * picks;
    loadout.explosionRadiusUnits += augment.explosionRadiusAdded * picks;
    loadout.needleStacks += augment.needleStacksAdded * picks;
    loadout.moveSpeedUnitsPerSecond *= augment.moveSpeedMultiplier ** picks;
    loadout.enemySpeedMultiplier *= augment.enemySpeedMultiplier ** picks;
    loadout.bombRadiusUnits *= augment.bombRadiusMultiplier ** picks;
    loadout.maxBombs += augment.maxBombsAdded * picks;
    loadout.bombEarnedEveryWaves += augment.bombEarnedEveryWavesAdded * picks;
    loadout.maxLives += augment.maxLivesAdded * picks;
}

function recompute(world: World, loadout: ShipLoadout, picks: readonly Int[]): void {
    const config = world.resources.get(SwarmConfig);
    const baseDamage = resetToBaseReturningBulletDamage(world, loadout, config);
    const augments = config.augments.list;
    for (let i = 0; i < augments.length; i++) {
        const count = picksOf(picks, i);
        if (count !== NOT_PICKED) applyAugment(loadout, augments[i], count);
    }
    loadout.maxLives = Math.max(MIN_LIVES, loadout.maxLives);
    loadout.bulletDamage = Math.max(config.weapon.minBulletDamage, loadout.bulletDamage);
    loadout.firesHeavyBullets = loadout.bulletDamage >= baseDamage + config.weapon.heavyBulletExtraDamage;
    loadout.computedPicks.length = 0;
    for (const count of picks) loadout.computedPicks.push(count);
    loadout.computedTick = world.time.tickCount;
}

export function shipLoadoutOf(world: World): ShipLoadout {
    const loadout = world.resources.getOrCreate(ShipLoadout);
    const picks = world.resources.get(SwarmState).augmentPicks;
    if (loadout.computedTick !== world.time.tickCount || !samePicks(loadout.computedPicks, picks)) recompute(world, loadout, picks);
    return loadout;
}

export function offerAugments(world: World, state: SwarmState): void {
    const config = world.resources.get(SwarmConfig);
    const augments = config.augments;
    const pool = augments.list.map((_, index) => index);
    const count = Math.min(augments.choices, pool.length);
    if (count <= NO_CHOICES) throw new Error(`SwarmConfig.augments offers no choices: set "choices" and list augments in ${SWARM_CONFIG_FILE}`);
    const random = seededRandomOf(world, config.randomSeed);
    for (let i = 0; i < count; i++) {
        const swap = i + random.indexBelow(pool.length - i);
        const picked = pool[swap];
        pool[swap] = pool[i];
        pool[i] = picked;
    }
    state.augmentChoices = pool.slice(0, count);
    state.phase = SwarmPhase.Choosing;
}

export function presentPickBursts(world: World, ships: readonly ShipSpot[]): void {
    const buffer = commandBufferOf(world), prefab = world.resources.get(SwarmConfig).effects.augmentPicked;
    for (const ship of ships) spawnShipEffect(buffer, world, prefab, PICK_BURST_FIELD, ship.entity, ship.x, ship.y);
}

export interface ShipSpot {
    readonly entity: Entity;
    readonly x: number;
    readonly y: number;
}

export class AugmentPickSystem extends System {
    private _commands = this.createEntityQuery([Ship, ShipCommand]);
    private _ships = this.createEntityQuery([Ship, LocalPosition]);
    private _choice = NO_AUGMENT_CHOICE;
    private _picking = false;
    private _capacity = 0;
    private readonly _spots: ShipSpot[] = [];

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmGameFlowSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._commands);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        this._choice = NO_AUGMENT_CHOICE;
        this._picking = state.phase === SwarmPhase.Choosing;
        this._commands.stream(PICK_ROWS).consume(({command}) => {
            if (command.augmentPresses === command.appliedAugmentPresses) return Unchanged;
            command.appliedAugmentPresses = command.augmentPresses;
            if (this._picking && this._choice === NO_AUGMENT_CHOICE) this._choice = command.augmentChoice;
            return undefined;
        });
        if (this._choice >= 0 && this._choice < state.augmentChoices.length) this.pick(state, this._choice);
    }

    private pick(state: SwarmState, choice: number): void {
        const config = this.world.resources.get(SwarmConfig);
        const index = state.augmentChoices[choice];
        const augment = config.augments.list[index];
        const picks = config.augments.list.map((_, augment) => picksOf(state.augmentPicks, augment));
        picks[index] += ONE_PICK;
        state.augmentPicks = picks;
        const loadout = shipLoadoutOf(this.world);
        state.lives = Math.min(loadout.maxLives, Math.max(MIN_LIVES, state.lives + augment.livesAdded));
        state.bombs = Math.min(state.bombs, loadout.maxBombs);
        this.offerNextOrResume(state);
        this._capacity = loadout.magazineCapacity;
        this._ships.stream(REFILL_ROWS).consume(({ship}) => {
            ship.magazineShots = this._capacity;
        });
        if (!presentsEffects(this.world)) return;
        this._spots.length = 0;
        this._ships.stream(SHIP_ROWS, WITH_ENTITIES).consume(({entity, ship}) => {
            this._spots.push({entity, x: ship.xUnits, y: ship.yUnits});
        });
        presentPickBursts(this.world, this._spots);
    }

    private offerNextOrResume(state: SwarmState): void {
        if (state.augmentOffersQueued > NO_QUEUED_OFFERS) {
            state.augmentOffersQueued--;
            offerAugments(this.world, state);
            return;
        }
        state.augmentChoices = [];
        state.phase = SwarmPhase.Playing;
    }
}

export class AugmentBoardSystem extends System {
    private _boards = this.createEntityQuery([SwarmAugment]);
    private _state!: SwarmState;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ScoreboardSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        if (this._boards.entityCountIncludingDisabled() === NO_AUGMENT_GHOSTS) {
            this.spawnBoards();
            return;
        }
        this._state = this.world.resources.get(SwarmState);
        this._boards.stream(BOARD_WRITE_ROWS).consume(({board}) => {
            const picks = picksOf(this._state.augmentPicks, board.augment);
            const offeredAs = this._state.augmentChoices.indexOf(board.augment);
            if (board.picks === picks && board.offeredAs === offeredAs) return Unchanged;
            board.picks = picks;
            board.offeredAs = offeredAs;
            return undefined;
        });
    }

    private spawnBoards(): void {
        const config = this.world.resources.get(SwarmConfig);
        const prefab = requirePrefab(config.coop.augment, AUGMENT_PREFAB_FIELD, SWARM_CONFIG_FILE);
        const spawner = this.world.resources.get(PrefabSpawner), buffer = commandBufferOf(this.world);
        for (let augment = 0; augment < config.augments.list.length; augment++) {
            spawner.spawn(buffer, prefab).rootComponent(SwarmAugment).augment = augment;
        }
    }
}

export class AugmentBoardMirrorSystem extends System {
    private _boards = this.createEntityQuery([SwarmAugment]);
    private _ships = this.createEntityQuery([Ship, LocalPosition]);
    private readonly _picks: Int[] = [];
    private readonly _choices: Int[] = [];
    private readonly _spots: ShipSpot[] = [];
    private _shownOwned = UNSEEN_COUNT;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ScoreboardMirrorSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [ShipCommandSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._boards);
    }

    onUpdate(): void {
        if (!isConnectedClient(this.world)) return;
        const state = this.world.resources.get(SwarmState);
        const picks = this._picks, choices = this._choices;
        picks.length = 0;
        choices.length = 0;
        this._boards.stream(BOARD_READ_ROWS).consume(({board}) => {
            while (picks.length <= board.augment) picks.push(NOT_PICKED);
            picks[board.augment] = board.picks;
            if (board.offeredAs === NO_AUGMENT_CHOICE) return;
            while (choices.length <= board.offeredAs) choices.push(NO_AUGMENT_CHOICE);
            choices[board.offeredAs] = board.augment;
        });
        if (!samePicks(state.augmentPicks, picks)) state.augmentPicks = [...picks];
        if (!sameChoices(state.augmentChoices, choices)) state.augmentChoices = choices.filter(isOffered);
        const owned = augmentsOwned(picks);
        if (this._shownOwned !== UNSEEN_COUNT && owned > this._shownOwned) this.presentPick();
        this._shownOwned = owned;
    }

    private presentPick(): void {
        this._spots.length = 0;
        this._ships.stream(SHIP_ROWS, WITH_ENTITIES).consume(({entity, position}) => {
            this._spots.push({entity, x: position.x, y: position.y});
        });
        presentPickBursts(this.world, this._spots);
    }
}
