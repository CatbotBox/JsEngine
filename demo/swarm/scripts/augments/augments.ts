import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, Resource, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor, World} from "@jsengine/engine/core";
import {NetworkClient, NetworkServer, PredictedSimulationGroup} from "@jsengine/engine/network";
import {Lifetime} from "@jsengine/engine/motion";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import type {Int} from "@jsengine/engine/scene";
import {seededRandomOf} from "@jsengine/engine/math";
import {LocalPosition} from "@jsengine/engine/translation";
import {Bullet, NO_AUGMENT_CHOICE, Ship, ShipCommand, SwarmAugment, UNSEEN_COUNT} from "../components";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/config";
import type {AugmentConfig, ShipModel} from "../../generated/config";
import {isConnectedClient, presentsEffects, SWARM_CONFIG_FILE} from "../session";
import {spawnShipEffect} from "../fx/effects";
import {shipModelAt} from "../flow/runOptions";
import {SwarmGameFlowSystem} from "../flow/gameFlow";
import {ScoreboardMirrorSystem, ScoreboardSystem} from "../flow/scoreboard";
import {ShipCommandSystem} from "../player/ship";

const RAD_PER_DEGREE = Math.PI / 180;
const UNSCALED = 1;
const MIN_LIVES = 1;
const NOT_PICKED = 0;
const ONE_PICK = 1;
const NO_CHOICES = 0;
const NO_AUGMENT_GHOSTS = 0;
const NO_QUEUED_OFFERS = 0;
const NO_REROLLS = 0;
const NOT_COMPUTED_TICK = -1;
const NOT_FOUND = -1;
const NO_LIVES_ADDED = 0;
const NO_EXCLUDED_CHOICES: readonly Int[] = [];
const BULLET_PREFAB_FIELD = "SwarmConfig.weapon.bullet";
const AUGMENT_PREFAB_FIELD = "SwarmConfig.coop.augment";
const PICK_BURST_FIELD = "SwarmConfig.effects.augmentPicked";
const PICK_ROWS = {write: {command: ShipCommand}};
const REFILL_ROWS = {write: {ship: Ship}};
const SHIP_ROWS = {read: {ship: Ship, position: LocalPosition}};
const BOARD_WRITE_ROWS = {write: {board: SwarmAugment}};
const BOARD_READ_ROWS = {read: {board: SwarmAugment}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class ShipLoadout {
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
}

export class ShipLoadouts extends Resource {
    public readonly team = new ShipLoadout();
    public readonly models: ShipLoadout[] = [];
    public readonly computedPicks: Int[] = [];
    public computedShipLivesAdded = NO_LIVES_ADDED;
    public computedTick = NOT_COMPUTED_TICK;
}

export function picksOf(picks: readonly Int[], augment: number): number {
    return picks[augment] ?? NOT_PICKED;
}

function augmentIndexNamed(config: SwarmConfig, name: string): number {
    const index = config.augments.list.findIndex(augment => augment.name === name);
    if (index === NOT_FOUND) throw new Error(`SwarmConfig.shipModels starts a ship with the augment "${name}", which SwarmConfig.augments.list does not name: fix the name in ${SWARM_CONFIG_FILE}`);
    return index;
}

export function effectivePicksOf(config: SwarmConfig, teamPicks: readonly Int[], model: ShipModel): Int[] {
    const picks = config.augments.list.map((_, augment) => picksOf(teamPicks, augment));
    for (const starting of model.startingAugments) picks[augmentIndexNamed(config, starting.augment)] += starting.picks;
    return picks;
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

interface BulletDefaults {
    readonly damage: number;
    readonly lifetimeMs: number;
}

function bulletDefaultsOf(world: World, config: SwarmConfig): BulletDefaults {
    const template = world.resources.get(PrefabSpawner).templateOf(requirePrefab(config.weapon.bullet, BULLET_PREFAB_FIELD, SWARM_CONFIG_FILE));
    const bullet = template.rootComponentDefaults(Bullet), lifetime = template.rootComponentDefaults(Lifetime);
    if (bullet === undefined || lifetime === undefined) throw new Error(`${BULLET_PREFAB_FIELD} "${template.sourcePath}" needs Bullet and Lifetime on its root entity`);
    return {damage: bullet.remainingDamage, lifetimeMs: lifetime.durationMs};
}

function resetToBase(loadout: ShipLoadout, config: SwarmConfig, bullet: BulletDefaults): void {
    const {weapon, ship, bomb} = config;
    loadout.fireRateShotsPerSecond = weapon.fireRateShotsPerSecond;
    loadout.bulletsPerShot = weapon.bulletsPerShot;
    loadout.fanSpacingRad = weapon.fanSpacingDegrees * RAD_PER_DEGREE;
    loadout.bulletDamage = bullet.damage;
    loadout.bulletSpeedUnitsPerSecond = weapon.bulletSpeedUnitsPerSecond;
    loadout.bulletLifetimeMs = bullet.lifetimeMs;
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
}

function applyShipModel(loadout: ShipLoadout, model: ShipModel): void {
    loadout.fireRateShotsPerSecond *= model.fireRateMultiplier;
    loadout.moveSpeedUnitsPerSecond *= model.moveSpeedMultiplier;
    loadout.bombRadiusUnits *= model.bombRadiusMultiplier;
    loadout.maxLives += model.maxLivesAdded;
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

function applyPicks(loadout: ShipLoadout, config: SwarmConfig, picks: readonly Int[]): void {
    const augments = config.augments.list;
    for (let i = 0; i < augments.length; i++) {
        const count = picksOf(picks, i);
        if (count !== NOT_PICKED) applyAugment(loadout, augments[i], count);
    }
}

function applyStartingAugments(loadout: ShipLoadout, config: SwarmConfig, model: ShipModel): void {
    const augments = config.augments.list;
    for (const starting of model.startingAugments) applyAugment(loadout, augments[augmentIndexNamed(config, starting.augment)], starting.picks);
}

function finish(loadout: ShipLoadout, config: SwarmConfig, bullet: BulletDefaults): void {
    loadout.maxLives = Math.max(MIN_LIVES, loadout.maxLives);
    loadout.bulletDamage = Math.max(config.weapon.minBulletDamage, loadout.bulletDamage);
    loadout.firesHeavyBullets = loadout.bulletDamage >= bullet.damage + config.weapon.heavyBulletExtraDamage;
}

function recompute(world: World, loadouts: ShipLoadouts, state: SwarmState): void {
    const config = world.resources.get(SwarmConfig), bullet = bulletDefaultsOf(world, config), picks = state.augmentPicks;
    const team = loadouts.team;
    resetToBase(team, config, bullet);
    applyPicks(team, config, picks);
    team.maxLives += state.shipLivesAdded;
    finish(team, config, bullet);
    const models = config.shipModels;
    loadouts.models.length = models.length;
    for (let index = 0; index < models.length; index++) {
        const loadout = loadouts.models[index] ??= new ShipLoadout();
        resetToBase(loadout, config, bullet);
        applyShipModel(loadout, models[index]);
        applyPicks(loadout, config, picks);
        applyStartingAugments(loadout, config, models[index]);
        finish(loadout, config, bullet);
    }
    loadouts.computedPicks.length = 0;
    for (const count of picks) loadouts.computedPicks.push(count);
    loadouts.computedShipLivesAdded = state.shipLivesAdded;
    loadouts.computedTick = world.time.tickCount;
}

function loadoutsOf(world: World): ShipLoadouts {
    const loadouts = world.resources.getOrCreate(ShipLoadouts);
    const state = world.resources.get(SwarmState);
    const stale = loadouts.computedTick !== world.time.tickCount || loadouts.computedShipLivesAdded !== state.shipLivesAdded || !samePicks(loadouts.computedPicks, state.augmentPicks);
    if (stale) recompute(world, loadouts, state);
    return loadouts;
}

export function shipLoadoutOf(world: World, model: number): ShipLoadout {
    const loadouts = loadoutsOf(world);
    shipModelAt(world.resources.get(SwarmConfig), model);
    return loadouts.models[model];
}

export function teamLoadoutOf(world: World): ShipLoadout {
    return loadoutsOf(world).team;
}

function drawChoices(world: World, pool: Int[], count: number, drawn: Int[]): void {
    const random = seededRandomOf(world, world.resources.get(SwarmConfig).randomSeed);
    for (let i = 0; i < count; i++) {
        const swap = i + random.indexBelow(pool.length - i);
        const picked = pool[swap];
        pool[swap] = pool[i];
        pool[i] = picked;
        drawn.push(picked);
    }
}

export function offerAugments(world: World, state: SwarmState, excluded: readonly Int[] = NO_EXCLUDED_CHOICES): void {
    const augments = world.resources.get(SwarmConfig).augments;
    const count = Math.min(augments.choices, augments.list.length);
    if (count <= NO_CHOICES) throw new Error(`SwarmConfig.augments offers no choices: set "choices" and list augments in ${SWARM_CONFIG_FILE}`);
    const fresh: Int[] = [], repeated: Int[] = [], drawn: Int[] = [];
    for (let index = 0; index < augments.list.length; index++) (excluded.includes(index) ? repeated : fresh).push(index);
    const freshCount = Math.min(count, fresh.length);
    drawChoices(world, fresh, freshCount, drawn);
    drawChoices(world, repeated, count - freshCount, drawn);
    state.augmentChoices = drawn;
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
    private _rerollRequested = false;
    private _skipRequested = false;
    private _picking = false;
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
        this._rerollRequested = false;
        this._skipRequested = false;
        this._picking = state.phase === SwarmPhase.Choosing;
        this._commands.stream(PICK_ROWS).consume(({command}) => {
            const picked = command.augmentPresses !== command.appliedAugmentPresses;
            const rerolled = command.rerollPresses !== command.appliedRerollPresses;
            const skipped = command.skipPresses !== command.appliedSkipPresses;
            if (!picked && !rerolled && !skipped) return Unchanged;
            command.appliedAugmentPresses = command.augmentPresses;
            command.appliedRerollPresses = command.rerollPresses;
            command.appliedSkipPresses = command.skipPresses;
            if (!this._picking) return undefined;
            if (picked && this._choice === NO_AUGMENT_CHOICE) this._choice = command.augmentChoice;
            if (rerolled) this._rerollRequested = true;
            if (skipped) this._skipRequested = true;
            return undefined;
        });
        if (this._choice >= 0 && this._choice < state.augmentChoices.length) this.pick(state, this._choice);
        else if (this._rerollRequested && state.rerolls > NO_REROLLS) this.reroll(state);
        else if (this._skipRequested) this.skip(state);
    }

    private reroll(state: SwarmState): void {
        state.rerolls--;
        offerAugments(this.world, state, state.augmentChoices);
    }

    private skip(state: SwarmState): void {
        const augments = this.world.resources.get(SwarmConfig).augments;
        const raised = state.bombs + augments.skipBombs;
        state.bombs = augments.skipIgnoresBombCap ? raised : Math.max(state.bombs, Math.min(raised, teamLoadoutOf(this.world).maxBombs));
        this.offerNextOrResume(state);
    }

    private pick(state: SwarmState, choice: number): void {
        const config = this.world.resources.get(SwarmConfig);
        const index = state.augmentChoices[choice];
        const augment = config.augments.list[index];
        const maxBombsBefore = teamLoadoutOf(this.world).maxBombs;
        const picks = config.augments.list.map((_, augment) => picksOf(state.augmentPicks, augment));
        picks[index] += ONE_PICK;
        state.augmentPicks = picks;
        const team = teamLoadoutOf(this.world);
        state.lives = Math.min(team.maxLives, Math.max(MIN_LIVES, state.lives + augment.livesAdded));
        if (team.maxBombs < maxBombsBefore) state.bombs = Math.min(state.bombs, team.maxBombs);
        this.offerNextOrResume(state);
        this._ships.stream(REFILL_ROWS).consume(({ship}) => {
            ship.magazineShots = shipLoadoutOf(this.world, ship.model).magazineCapacity;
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
