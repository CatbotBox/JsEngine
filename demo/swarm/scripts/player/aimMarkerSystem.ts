import {BeforeTranslationSystemGroup, commandBufferOf, System} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {ActionInput, GhostOwner, InterpolatedGhost, localGhostOwnerOf, NO_GHOST_OWNER} from "@jsengine/engine/network";
import type {ReadonlyActionInput} from "@jsengine/engine/network";
import {Color, RenderBounds} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition, LocalToWorld} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/resources";
import type {AimMarkerConfig} from "../../generated/resources";
import {HIDDEN_OPACITY} from "../componentConventions";
import {presentsEffects} from "../session";
import {isShipModel} from "../flow/runOptions";
import {ShipEventEffectsSystem} from "../fx/shipEventEffectsSystem";
import {AimMarker, Ship, ShipCommand} from "./shipComponents";
import {isAiming, shipAimInto} from "./shipAim";
import type {ShipAim} from "./shipAim";
import {ShipLookSystem} from "./shipLookSystem";

const AIM_MARKER_ENTITY_NAME = "aim marker";
const FULL_OPACITY = 1;
const SHIP_ROWS = {read: {ship: Ship, input: ActionInput, command: ShipCommand, sprite: Sprite, position: LocalPosition}, optional: {owner: GhostOwner}};
const MARKER_ROWS = {write: {marker: AimMarker, sprite: Sprite, position: LocalPosition}};
const WITH_ENTITIES = {includeEntity: true} as const;

interface MarkedShip {
    x: number;
    y: number;
    z: number;
    aim: ShipAim;
    aiming: boolean;
    opacity: number;
    tint: Color;
}

interface ShipRow {
    entity: Entity;
    ship: Readonly<Pick<Ship, "xUnits" | "yUnits" | "model">>;
    input: ReadonlyActionInput;
    command: Readonly<Pick<ShipCommand, "aimXUnits" | "aimYUnits">>;
    sprite: Readonly<Pick<Sprite, "opacity">>;
    position: Readonly<Pick<LocalPosition, "x" | "y" | "z">>;
    owner?: Readonly<Pick<GhostOwner, "connectionId">>;
}

interface MarkerRow {
    entity: Entity;
    marker: AimMarker;
    sprite: Sprite;
    position: Pick<LocalPosition, "x" | "y" | "z">;
}

function markedShip(): MarkedShip {
    return {x: 0, y: 0, z: 0, aim: {right: 0, down: 0}, aiming: false, opacity: HIDDEN_OPACITY, tint: Color.WHITE};
}

function aimMarkerFadeOf(config: AimMarkerConfig, idleMs: number): number {
    if (idleMs <= config.holdMs) return FULL_OPACITY;
    if (config.fadeMs <= 0) return HIDDEN_OPACITY;
    return Math.max(HIDDEN_OPACITY, FULL_OPACITY - (idleMs - config.holdMs) / config.fadeMs);
}

export class AimMarkerSystem extends System {
    private _ships = this.createEntityQuery([Ship, ActionInput, ShipCommand, Sprite, LocalPosition], [InterpolatedGhost]);
    private _markers = this.createEntityQuery([AimMarker, Sprite, LocalPosition]);
    private readonly _shipsByEntity = new Map<Entity, MarkedShip>();
    private readonly _spareShips: MarkedShip[] = [];
    private readonly _shipsWithMarkers = new Set<Entity>();
    private readonly _shipsAwaitingMarkers = new Set<Entity>();
    private _actions!: ProjectInputActions;
    private _swarmConfig!: SwarmConfig;
    private _config!: AimMarkerConfig;
    private _buffer!: EntityCommandBuffer;
    private _localOwner = NO_GHOST_OWNER;
    private _firing = false;
    private _elapsedMs = 0;

    private readonly sampleShip = ({entity, ship, input, command, sprite, position, owner}: ShipRow): void => {
        if ((owner?.connectionId ?? NO_GHOST_OWNER) !== this._localOwner) return;
        const marked = this._spareShips.pop() ?? markedShip();
        marked.x = position.x;
        marked.y = position.y;
        marked.z = position.z;
        shipAimInto(marked.aim, input, this._actions, command, ship);
        marked.aiming = this._firing && isAiming(marked.aim);
        marked.opacity = sprite.opacity;
        marked.tint = isShipModel(this._swarmConfig, ship.model) ? this._swarmConfig.shipModels[ship.model].aimMarkerTint : Color.WHITE;
        this._shipsByEntity.set(entity, marked);
    };

    private readonly placeMarker = ({entity, marker, sprite, position}: MarkerRow): void => {
        const marked = this._shipsByEntity.get(marker.ship);
        if (marked === undefined) {
            this._buffer.destroyEntity(entity);
            return;
        }
        this._shipsWithMarkers.add(marker.ship);
        if (marked.aiming) {
            const length = Math.hypot(marked.aim.right, marked.aim.down);
            marker.directionX = marked.aim.right / length;
            marker.directionY = marked.aim.down / length;
            marker.idleMs = 0;
        } else {
            marker.idleMs += this._elapsedMs;
        }
        const distance = this._config.distanceUnits;
        position.x = marked.x + marker.directionX * distance;
        position.y = marked.y + marker.directionY * distance;
        position.z = marked.z;
        sprite.opacity = aimMarkerFadeOf(this._config, marker.idleMs) * marked.opacity;
        sprite.tint = marked.tint;
    };

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipLookSystem, ShipEventEffectsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._ships);
        this.requireAnyForUpdate(this._markers);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (!presentsEffects(this.world)) return;
        const resources = this.world.resources;
        this._swarmConfig = resources.get(SwarmConfig);
        this._config = this._swarmConfig.ship.aimMarker;
        this._firing = resources.get(SwarmState).phase === SwarmPhase.Playing;
        this._localOwner = localGhostOwnerOf(this.world);
        this._elapsedMs = this.world.time.deltaTimeMs;
        this._buffer = commandBufferOf(this.world);
        for (const marked of this._shipsByEntity.values()) this._spareShips.push(marked);
        this._shipsByEntity.clear();
        this._shipsWithMarkers.clear();
        this._ships.stream(SHIP_ROWS, WITH_ENTITIES).consume(this.sampleShip);
        this._markers.stream(MARKER_ROWS, WITH_ENTITIES).consume(this.placeMarker);
        for (const ship of this._shipsAwaitingMarkers) {
            if (this._shipsWithMarkers.has(ship) || !this._shipsByEntity.has(ship)) this._shipsAwaitingMarkers.delete(ship);
        }
        for (const ship of this._shipsByEntity.keys()) {
            if (!this._shipsWithMarkers.has(ship) && !this._shipsAwaitingMarkers.has(ship)) this.spawnMarker(ship);
        }
    }

    private spawnMarker(ship: Entity): void {
        const image = this._config.image, marked = this._shipsByEntity.get(ship);
        if (image === undefined || marked === undefined) return;
        const marker = new AimMarker();
        marker.ship = ship;
        marker.idleMs = this._config.holdMs + this._config.fadeMs;
        const sprite = new Sprite(image, marked.tint);
        sprite.opacity = HIDDEN_OPACITY;
        this._buffer.createEntity(AIM_MARKER_ENTITY_NAME, [new LocalPosition(marked.x, marked.y, marked.z), sprite, new LocalToWorld(), new RenderBounds(), marker]);
        this._shipsAwaitingMarkers.add(ship);
    }
}
