import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {seededRandomOf} from "@jsengine/engine/math";
import type {Random} from "@jsengine/engine/math";
import {GhostOwner, NetworkServer, NetworkViewpoint, NO_GHOST_OWNER, PredictedSimulationGroup} from "@jsengine/engine/network";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {UnderworksConfig} from "../../generated/resources";
import {ArrivalArea} from "../land/groundComponents";
import {LandTiles} from "../land/landTiles";
import {isServing, playsAlone, UNDERWORKS_CONFIG_FILE} from "../session";
import {Digger} from "./diggerComponents";
import {unusedName} from "./diggerNames";
import type {DiggerName} from "./diggerNames";

const DIGGER_PREFAB_FIELD = "UnderworksConfig.diggerPrefab";
const ANY_SEED = undefined;
const MOST_SPOT_TRIES = 100;
const ROSTER_ROWS = {read: {digger: Digger, owner: GhostOwner}};
const AREA_ROWS = {area: ArrivalArea, position: LocalPosition};
const WITH_ENTITIES = {includeEntity: true} as const;

export class DiggerRosterSystem extends System {
    private readonly _diggers = this.createEntityQuery([Digger, GhostOwner]);
    private readonly _arrivals = this.createEntityQuery([ArrivalArea, LocalPosition]);
    private readonly _wanted = new Set<number>();
    private readonly _names: DiggerName[] = [];
    private _buffer!: EntityCommandBuffer;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(UnderworksConfig);
    }

    public onUpdate(): void {
        const wanted = this._wanted, server = isServing(this.world) ? this.world.resources.get(NetworkServer) : undefined;
        if (server === undefined && !playsAlone(this.world)) return;
        this._buffer = commandBufferOf(this.world);
        wanted.clear();
        this._names.length = 0;
        if (server === undefined) wanted.add(NO_GHOST_OWNER);
        else for (const {id} of server.connections) wanted.add(id);
        this._diggers.stream(ROSTER_ROWS, WITH_ENTITIES).consume(({entity, digger, owner}) => {
            if (wanted.delete(owner.connectionId)) this._names.push({firstName: digger.firstName, secondName: digger.secondName});
            else this._buffer.destroyEntity(entity);
        });
        const tiles = this.world.resources.getOrCreate(LandTiles);
        if (wanted.size === 0 || !tiles.find(this.world) || tiles.isEmpty) return;
        for (const ownerId of wanted) {
            const digger = this.spawnFor(ownerId), connection = server?.connectionWithId(ownerId);
            if (digger !== undefined && connection !== undefined) this._buffer.addComponent(connection.entity, new NetworkViewpoint(digger));
        }
    }

    private spawnFor(ownerId: number): Entity | undefined {
        const arrival = this._arrivals.tryGetSingleton(AREA_ROWS);
        if (arrival === undefined) return undefined;
        const config = this.world.resources.get(UnderworksConfig), random = seededRandomOf(this.world, ANY_SEED);
        const spawned = this.world.resources.get(PrefabSpawner).spawn(this._buffer, requirePrefab(config.diggerPrefab, DIGGER_PREFAB_FIELD, UNDERWORKS_CONFIG_FILE));
        const name = unusedName(config, random, ({firstName, secondName}) => this._names.some(used => used.firstName === firstName && used.secondName === secondName));
        this._names.push(name);
        spawned.rootComponent(GhostOwner).connectionId = ownerId;
        Object.assign(spawned.rootComponent(Digger), {...name, suit: random.indexBelow(config.suits.length)});
        this.place(spawned.rootComponent(LocalPosition), arrival.position, arrival.area, random, config.walk.bodyRadiusUnits);
        return spawned.root;
    }

    private place(position: LocalPosition, middle: Readonly<Pick<LocalPosition, "x" | "y">>, {halfWidthUnits, halfHeightUnits}: Readonly<ArrivalArea>, random: Random, radiusUnits: number): void {
        const tiles = this.world.resources.get(LandTiles);
        for (let attempt = 0; attempt < MOST_SPOT_TRIES; attempt++) {
            position.x = Math.round(middle.x + random.between(-halfWidthUnits, halfWidthUnits));
            position.y = Math.round(middle.y + random.between(-halfHeightUnits, halfHeightUnits));
            if (tiles.hasRoomAt(position.x, position.y, radiusUnits)) return;
        }
    }
}
