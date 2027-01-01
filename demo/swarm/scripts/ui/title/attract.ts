import {BeforeTranslationSystemGroup, commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {activeRenderBackend} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition, LocalToWorld, Parent} from "@jsengine/engine/translation";
import {FULL_TURN_RAD, HALF, MS_PER_SECOND} from "@jsengine/engine/math";
import {SwarmAttract, SwarmAttractShip} from "./titleComponents";
import {SwarmConfig} from "../../../generated/resources";
import type {AttractConfig} from "../../../generated/resources";
import {SwarmArena, SwarmArenaSystem} from "../../arena/arena";
import {wrappedFraction} from "../../arena/starPlacement";
import {TurningArt} from "../../looks/turningArt";

const ATTRACT_ENTITY_NAME = "attract swarmer";
const LEADER_SLOT = 0;
const SLOTS_PER_RANK = 2;
const UPPER_WING = -1;
const LOWER_WING = 1;
const WING_RISE_PER_RANK = 0.5;
const BOB_PHASE_PER_RANK_RAD = 0.6;
const WING_BEAT_OFFSET_MS = 70;
const ORIGIN = 0;
const POSITION_STRIDE = LocalPosition.f32Width;
const POSITION_X = 0;
const POSITION_Y = 1;
const WITH_ENTITIES = {includeEntity: true} as const;
const ANCHOR_ROWS = {read: {attract: SwarmAttract}};
const SHIP_ROWS = {read: {ship: SwarmAttractShip}, write: {position: LocalPosition}};

function rankOf(slot: number): number {
    return Math.ceil(slot / SLOTS_PER_RANK);
}

function wingOf(slot: number): number {
    return slot % SLOTS_PER_RANK === 0 ? LOWER_WING : UPPER_WING;
}

export class TitleAttractSystem extends System {
    private _anchors = this.createEntityQuery([SwarmAttract, LocalToWorld]);
    private _ships = this.createEntityQuery([SwarmAttractShip, LocalPosition]);
    private _anchor: Entity = NULL_ENTITY;
    private _spawnQueued = false;
    private _elapsedSeconds = 0;
    private _config!: AttractConfig;
    private _leaderX = ORIGIN;
    private _bandY = ORIGIN;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmArenaSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(SwarmArena);
        this.requireAnyForUpdate(this._anchors);
    }

    onUpdate(): void {
        if (activeRenderBackend(this.world) === undefined) return;
        this._config = this.world.resources.get(SwarmConfig).backdrop.attract;
        this._elapsedSeconds += this.world.time.deltaTimeMs / MS_PER_SECOND;
        this.placeLeader();
        if (this._ships.entityCountIncludingDisabled() === 0) {
            if (!this._spawnQueued) this.spawnShips();
            this._spawnQueued = true;
            return;
        }
        this._spawnQueued = false;
        this._ships.stream(SHIP_ROWS).consumeSpans(({start, end, cols, stores}) => {
            const positions = cols.position!, ships = stores.ship!;
            for (let i = start; i < end; i++) {
                const slot = (ships.get(i) as SwarmAttractShip).slot, p = i * POSITION_STRIDE;
                positions[p + POSITION_X] = this.xOf(slot);
                positions[p + POSITION_Y] = this.yOf(slot);
            }
        });
    }

    private placeLeader(): void {
        const view = this.world.resources.get(SwarmArena).view, config = this._config;
        const formationLength = rankOf(config.count) * config.spacingUnits;
        const travel = view.widthUnits + formationLength + config.spacingUnits;
        this._leaderX = travel > 0 ? (wrappedFraction(this._elapsedSeconds * config.speedUnitsPerSecond / travel) - HALF) * travel + formationLength * HALF : ORIGIN;
        this._bandY = config.bandFraction * view.heightUnits;
    }

    private xOf(slot: number): number {
        return this._leaderX - rankOf(slot) * this._config.spacingUnits;
    }

    private yOf(slot: number): number {
        const config = this._config, rank = rankOf(slot);
        const wing = slot === LEADER_SLOT ? ORIGIN : wingOf(slot) * rank * config.spacingUnits * WING_RISE_PER_RANK;
        return this._bandY + wing + config.bobUnits * Math.sin(FULL_TURN_RAD * config.bobHz * this._elapsedSeconds + rank * BOB_PHASE_PER_RANK_RAD);
    }

    private spawnShips(): void {
        const image = this._config.image;
        if (image === undefined) return;
        this._anchor = NULL_ENTITY;
        this._anchors.stream(ANCHOR_ROWS, WITH_ENTITIES).consume(({entity}) => {
            if (this._anchor === NULL_ENTITY) this._anchor = entity;
        });
        const buffer = commandBufferOf(this.world);
        for (let slot = 0; slot < this._config.count; slot++) {
            const ship = new SwarmAttractShip();
            ship.slot = slot;
            const position = new LocalPosition(this.xOf(slot), this.yOf(slot), this._config.depthUnits);
            buffer.createEntity(ATTRACT_ENTITY_NAME, [new Parent(this._anchor), position, new Sprite(image), new LocalToWorld(), ship, this.artOf(slot)]);
        }
    }

    private artOf(slot: number): TurningArt {
        const art = new TurningArt();
        art.animation = this._config.art;
        art.elapsedMs = slot * WING_BEAT_OFFSET_MS;
        return art;
    }
}
