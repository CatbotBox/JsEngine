import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {Items} from "@jsengine/engine/items";
import {seededRandomOf} from "@jsengine/engine/math";
import type {Random} from "@jsengine/engine/math";
import type {NetworkServerConnection} from "@jsengine/engine/network";
import {GhostOwner, NetworkServer, NetworkSettings, NetworkViewpoint, NO_GHOST_OWNER, positionQuantizeStepOf, PredictedSimulationGroup} from "@jsengine/engine/network";
import {keepPlayerKeys} from "@jsengine/engine/players";
import {SavedWorld} from "@jsengine/engine/savedWorlds";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {JobsConfig, MmoConfig} from "../../generated/resources";
import {ArrivalArea} from "../land/groundComponents";
import {LandTiles} from "../land/landTiles";
import {PlayerRecord} from "../belongings/belongingsComponents";
import {belongingsOf} from "../belongings/ownBelongings";
import {isServing, playsAlone, MMO_CONFIG_FILE} from "../session";
import {Digger} from "./diggerComponents";
import {unusedName} from "./diggerNames";
import type {DiggerName} from "./diggerNames";
import {SavedLand} from "../saving/landSavingSystem";
import {SAVED_DIGGERS} from "../saving/savedDiggers";

const DIGGER_PREFAB_FIELD = "MmoConfig.diggerPrefab";
const VISITOR = "visitor-";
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
    private readonly _keys = new Map<number, string>();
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
        this.requireResourceForUpdate(SavedWorld);
        this.requireResourceForUpdate(MmoConfig);
        this.requireResourceForUpdate(JobsConfig);
    }

    public onUpdate(): void {
        const wanted = this._wanted, server = isServing(this.world) ? this.world.resources.get(NetworkServer) : undefined;
        if (server === undefined && !playsAlone(this.world)) return;
        keepPlayerKeys(this.world, this.world.resources.get(SavedWorld));
        this._buffer = commandBufferOf(this.world);
        wanted.clear();
        this._names.length = 0;
        if (server === undefined) wanted.add(NO_GHOST_OWNER);
        else for (const {id} of server.connections) wanted.add(id);
        this._diggers.stream(ROSTER_ROWS, WITH_ENTITIES).consume(({entity, digger, owner}) => {
            if (wanted.delete(owner.connectionId)) this._names.push({firstName: digger.firstName, secondName: digger.secondName});
            else this.leave(entity, owner.connectionId);
        });
        if (wanted.size === 0 || this.world.resources.tryGet(SavedLand) === undefined || !this.world.resources.getOrCreate(LandTiles).find(this.world)) return;
        for (const ownerId of wanted) {
            const connection = server?.connectionWithId(ownerId), digger = this.spawnFor(ownerId, connection);
            if (digger !== undefined && connection !== undefined) this._buffer.addComponent(connection.entity, new NetworkViewpoint(digger));
        }
    }

    private leave(digger: Entity, connectionId: number): void {
        const key = this._keys.get(connectionId), items = this.world.resources.tryGet(Items), belongings = belongingsOf(this.world, digger);
        if (items !== undefined && belongings !== undefined) {
            for (const container of [belongings.bag, belongings.worn]) {
                if (!items.isOpen(container)) continue;
                if (key === undefined) items.discard(container);
                else items.close(container);
            }
        }
        if (key !== undefined) this.world.resources.get(SavedWorld).release(SAVED_DIGGERS, key);
        this._keys.delete(connectionId);
        this._buffer.destroyEntity(digger);
    }

    private follow(digger: Entity, key: string): void {
        this.world.resources.get(SavedWorld).follow(SAVED_DIGGERS, key, () => {
            if (!this.entityManager.exists(digger)) return undefined;
            const place = this.entityManager.getComponent<LocalPosition>(digger, LocalPosition), look = this.entityManager.getComponent<Digger>(digger, Digger);
            return place === undefined || look === undefined ? undefined : {place, mapEdition: this.world.resources.get(SavedLand).tiles.edition, look};
        });
    }

    private spawnFor(ownerId: number, connection: NetworkServerConnection | undefined): Entity | undefined {
        const arrival = this._arrivals.tryGetSingleton(AREA_ROWS);
        if (arrival === undefined) return undefined;
        const config = this.world.resources.get(MmoConfig), random = seededRandomOf(this.world, ANY_SEED);
        const spawned = this.world.resources.get(PrefabSpawner).spawn(this._buffer, requirePrefab(config.diggerPrefab, DIGGER_PREFAB_FIELD, MMO_CONFIG_FILE));
        const key = connection === undefined || connection.playerId === "" ? undefined : connection.playerId;
        const savedOrNone = key === undefined ? undefined : this.world.resources.get(SavedWorld).get(SAVED_DIGGERS, key);
        const name = savedOrNone?.look ?? unusedName(config, random, ({firstName, secondName}) => this._names.some(used => used.firstName === firstName && used.secondName === secondName));
        this._names.push(name);
        spawned.rootComponent(GhostOwner).connectionId = ownerId;
        Object.assign(spawned.rootComponent(Digger), {...name, suit: savedOrNone?.look.suit ?? random.indexBelow(config.suits.length)});
        spawned.rootComponent(PlayerRecord).key = key ?? `${VISITOR}${ownerId}`;
        const position = spawned.rootComponent(LocalPosition);
        const {resources} = this.world, roundingStepUnits = positionQuantizeStepOf(resources.tryGet(NetworkSettings));
        if (savedOrNone?.mapEdition === resources.get(SavedLand).tiles.edition && resources.get(LandTiles).hasRoomAtRounded(savedOrNone.place.x, savedOrNone.place.y, config.walk.bodyRadiusUnits, roundingStepUnits)) Object.assign(position, savedOrNone.place);
        else this.place(position, arrival.position, arrival.area, random, config.walk.bodyRadiusUnits);
        if (key !== undefined) {
            this._keys.set(ownerId, key);
            this.follow(spawned.root, key);
        }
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
