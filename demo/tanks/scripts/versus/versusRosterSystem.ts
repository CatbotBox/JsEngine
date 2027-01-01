import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, NetworkServer, PredictedSimulationGroup} from "@jsengine/engine/network";
import type {NetworkServerConnection} from "@jsengine/engine/network";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../../generated/resources";
import type {TankSpawnPoint} from "../../generated/resources";
import {BOT_OWNER, FIRST_BOT_STYLE, isAlive, STANDARD_KIND, Tank} from "../components";
import {isServerHost, isVersus, TANKS_CONFIG_FILE} from "../session";
import {runsArena} from "../flow/runPhases";
import {TanksGameFlowSystem} from "../flow/gameFlowSystem";
import {spawnTank} from "../arenaSpawns";
import {currentArenaOf, noiseGroupOf} from "../campaign";
import {botWakeTickOf, spawnBotTank} from "../bots/botSpawns";
import {noiseKeyOf} from "../seededNoise";
import {PlayerTankSystem} from "../playerTankSystem";
import {TankBotSystem} from "../bots/tankBotSystem";
import {NO_SLOT, VersusPhase, VersusStanding} from "./versusComponents";
import {versusPhaseOf} from "./versusState";
import {EnemyPositions, farthestSpawnPointIndex, NO_SPAWN_POINT} from "./spawnChoice";

const STANDING_PREFAB_FIELD = "TanksConfig.freeForAll.standingPrefab";
const FIRST_SLOT = 1;
const NO_PLAYERS = 0;
const NO_BOTS = 0;
const NO_TANKS = 0;
const NO_SPAWN_POINTS = 0;
const NO_SLOTS_TAKEN = 0;
const PLAYER_SLOT = false;
const BOT_SLOT = true;
const STANDING_ROWS = {read: {standing: VersusStanding}};
const TANK_ROWS = {read: {tank: Tank, owner: GhostOwner, position: LocalPosition}};
const WITH_ENTITIES = {includeEntity: true} as const;

class RosterSlot {
    public entity: Entity = NULL_ENTITY;
    public ownerId = BOT_OWNER;
    public bot = false;
    public botStyle = FIRST_BOT_STYLE;
    public hasTank = false;

    public get taken(): boolean {
        return this.entity !== NULL_ENTITY;
    }
}

export function versusBotOwnerOf(slot: number): number {
    return BOT_OWNER - slot;
}

function isConnected(connections: readonly NetworkServerConnection[], connectionId: number): boolean {
    for (let i = 0; i < connections.length; i++) {
        if (connections[i].id === connectionId) return true;
    }
    return false;
}

export class VersusRosterSystem extends System {
    private _standings = this.createEntityQuery([VersusStanding]);
    private _tanks = this.createEntityQuery([Tank, GhostOwner, LocalPosition]);
    private readonly _slots: RosterSlot[] = [];
    private readonly _enemies = new EnemyPositions();
    private _connections: readonly NetworkServerConnection[] = [];
    private _config!: TanksConfig;
    private _buffer!: EntityCommandBuffer;
    private _keptTanks = NO_TANKS;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TanksGameFlowSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PlayerTankSystem, TankBotSystem, PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
        this.requireResourceForUpdate(TanksConfig);
    }

    onUpdate(): void {
        if (!isServerHost(this.world) || !isVersus(this.world)) return;
        const phase = versusPhaseOf(this.world);
        if (phase === VersusPhase.Waiting) return;
        this._config = this.world.resources.get(TanksConfig);
        this._buffer = commandBufferOf(this.world);
        this._connections = this.world.resources.get(NetworkServer).connections;
        this.gatherSlots();
        this.seatPlayers();
        this.fillWithBots();
        if (!runsArena(this.world)) return;
        this.keepRosterTanks();
        if (phase === VersusPhase.Round) this.spawnMissingTanks();
    }

    private gatherSlots(): void {
        const slots = this._slots, slotCount = this._config.maxPlayers;
        while (slots.length < slotCount) slots.push(new RosterSlot());
        slots.length = slotCount;
        for (const slot of slots) {
            slot.entity = NULL_ENTITY;
            slot.hasTank = false;
        }
        this._standings.stream(STANDING_ROWS, WITH_ENTITIES).consume(({entity, standing}) => {
            const slot = slots[standing.slot - FIRST_SLOT];
            if (slot === undefined || slot.taken) {
                this._buffer.destroyEntity(entity);
                return;
            }
            slot.entity = entity;
            slot.ownerId = standing.ownerId;
            slot.bot = standing.bot;
            slot.botStyle = standing.botStyle;
        });
    }

    private seatPlayers(): void {
        for (let i = 0; i < this._slots.length; i++) {
            const slot = this._slots[i];
            if (slot.taken && !slot.bot && !isConnected(this._connections, slot.ownerId)) this.release(slot);
        }
        for (const connection of this._connections) {
            if (this.slotOfOwner(connection.id) !== NO_SLOT) continue;
            const slot = this.lowestSlotForPlayer();
            if (slot === NO_SLOT) continue;
            if (this._slots[slot - FIRST_SLOT].taken) this.release(this._slots[slot - FIRST_SLOT]);
            this.seat(slot, connection.id, PLAYER_SLOT, FIRST_BOT_STYLE);
        }
    }

    private fillWithBots(): void {
        const players = this.countSlots(PLAYER_SLOT), wanted = players === NO_PLAYERS ? NO_BOTS : Math.max(NO_BOTS, Math.min(this._config.freeForAll.minParticipants, this._slots.length) - players);
        let bots = this.countSlots(BOT_SLOT);
        while (bots > wanted) {
            this.release(this._slots[this.highestBotSlot() - FIRST_SLOT]);
            bots--;
        }
        const styles = this._config.freeForAll.botStyles;
        while (bots < wanted) {
            const slot = this.freeSlot();
            if (slot === NO_SLOT) return;
            this.seat(slot, versusBotOwnerOf(slot), BOT_SLOT, styles.length === 0 ? FIRST_BOT_STYLE : styles[(slot - FIRST_SLOT) % styles.length]);
            bots++;
        }
    }

    private seat(slotNumber: number, ownerId: number, bot: boolean, botStyle: number): void {
        const prefab = requirePrefab(this._config.freeForAll.standingPrefab, STANDING_PREFAB_FIELD, TANKS_CONFIG_FILE);
        const spawned = this.world.resources.get(PrefabSpawner).spawn(this._buffer, prefab), standing = spawned.rootComponent(VersusStanding);
        standing.slot = slotNumber;
        standing.ownerId = ownerId;
        standing.bot = bot;
        standing.botStyle = botStyle;
        const slot = this._slots[slotNumber - FIRST_SLOT];
        slot.entity = spawned.root;
        slot.ownerId = ownerId;
        slot.bot = bot;
        slot.botStyle = botStyle;
    }

    private release(slot: RosterSlot): void {
        this._buffer.destroyEntity(slot.entity);
        slot.entity = NULL_ENTITY;
    }

    private slotOfOwner(ownerId: number): number {
        for (let i = 0; i < this._slots.length; i++) {
            const slot = this._slots[i];
            if (slot.taken && slot.ownerId === ownerId) return i + FIRST_SLOT;
        }
        return NO_SLOT;
    }

    private freeSlot(): number {
        for (let i = 0; i < this._slots.length; i++) {
            if (!this._slots[i].taken) return i + FIRST_SLOT;
        }
        return NO_SLOT;
    }

    private lowestSlotForPlayer(): number {
        for (let i = 0; i < this._slots.length; i++) {
            if (!this._slots[i].taken || this._slots[i].bot) return i + FIRST_SLOT;
        }
        return NO_SLOT;
    }

    private highestBotSlot(): number {
        for (let i = this._slots.length - 1; i >= 0; i--) {
            if (this._slots[i].taken && this._slots[i].bot) return i + FIRST_SLOT;
        }
        return NO_SLOT;
    }

    private countSlots(bot: boolean): number {
        let count = NO_SLOTS_TAKEN;
        for (const slot of this._slots) {
            if (slot.taken && slot.bot === bot) count++;
        }
        return count;
    }

    private keepRosterTanks(): void {
        this._enemies.clear();
        this._keptTanks = NO_TANKS;
        this._tanks.stream(TANK_ROWS, WITH_ENTITIES).consume(({entity, tank, owner, position}) => {
            const slot = this._slots[tank.team - FIRST_SLOT];
            if (slot === undefined || !slot.taken || slot.ownerId !== owner.connectionId) {
                this._buffer.destroyEntity(entity);
                return;
            }
            slot.hasTank = true;
            this._keptTanks++;
            if (isAlive(tank)) this._enemies.add(position.x, position.y, tank.team);
        });
    }

    private spawnMissingTanks(): void {
        const points = currentArenaOf(this.world).spawnPoints, freshRound = this._keptTanks === NO_TANKS;
        if (points.length === NO_SPAWN_POINTS) throw new Error(`the arena ${currentArenaOf(this.world).name} in TanksConfig.arenas has no spawnPoints: list one per versus slot`);
        for (let i = 0; i < this._slots.length; i++) {
            const slot = this._slots[i], slotNumber = i + FIRST_SLOT;
            if (!slot.taken || slot.hasTank) continue;
            const chosen = freshRound ? NO_SPAWN_POINT : farthestSpawnPointIndex(points, this._enemies, slotNumber);
            const point = points[chosen === NO_SPAWN_POINT ? i % points.length : chosen];
            this.spawnSlotTank(slot, slotNumber, point);
            this._enemies.add(point.xUnits, point.yUnits, slotNumber);
        }
    }

    private spawnSlotTank(slot: RosterSlot, slotNumber: number, point: TankSpawnPoint): void {
        if (slot.bot) {
            spawnBotTank(this.world, this._buffer, {xUnits: point.xUnits, yUnits: point.yUnits, heading: point.heading, style: slot.botStyle}, slot.ownerId, slotNumber, botWakeTickOf(this.world), noiseKeyOf(noiseGroupOf(this.world), slotNumber));
            return;
        }
        spawnTank(this.world, this._buffer, {ownerId: slot.ownerId, playerNumber: slotNumber, team: slotNumber, kind: STANDARD_KIND}, point, this._config.tank.spawnProtectionMs);
    }
}
