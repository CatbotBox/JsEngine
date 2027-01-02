import {NetworkRoles} from "../../core/networkRoles";
import {BeforeTranslationSystemGroup} from "../../core/beforeTranslationSystemGroup";
import {System} from "../../core/system";
import type {SystemCtor} from "../../core/system";
import type {Entity} from "../../core/entity";
import {ViewpointPosition} from "../../network/ghostRelevancy";
import {GhostSendSystem} from "../../network/ghostSendSystem";
import {NetworkByteWriter} from "../../network/networkBytes";
import {NetworkConnection} from "../../network/networkConnection";
import {NetworkLinkState} from "../../network/networkLink";
import type {NetworkLink} from "../../network/networkLink";
import {NetworkMessageCodec} from "../../network/networkMessageCodec";
import {NetworkMessageKind} from "../../network/networkMessages";
import {NetworkServer} from "../../network/networkServer";
import type {NetworkServerConnection} from "../../network/networkServer";
import {NetworkViewpoint} from "../../network/networkViewpoint";
import {ticksPerSnapshotOf} from "../../network/snapshotCadence";
import {AfterPhysicsSystemGroup} from "../../physics/afterPhysicsSystemGroup";
import {TranslationSystemGroup} from "../../translation/translationSystemGroup";
import {TileMap} from "../tileMap";
import {TileMapSystem} from "../tileMapSystem";
import {NetworkTileMap} from "./networkTileMap";
import {ServerTileMaps} from "./serverTileMaps";
import type {ServedTileMap} from "./serverTileMaps";
import {TileReach} from "./tileReach";

const MAP_ROWS = {read: {map: TileMap, settings: NetworkTileMap}};
const VIEWPOINT_ROWS = {read: {connection: NetworkConnection, viewpoint: NetworkViewpoint}};
const NO_SNAPSHOT_DUE = 0;
const NO_ENTRIES = 0;
const KIND_BYTES = 1;
const LARGEST_HEADER_BYTES = 32;

type TileMapSettings = Pick<NetworkTileMap, "mapId" | "radiusUnits" | "bytesPerSnapshot">;

interface ServedMapRow {
    readonly served: ServedTileMap;
    readonly settings: TileMapSettings;
}

export class TilePieceSendSystem extends System {
    private readonly _maps = this.createEntityQuery([TileMap, NetworkTileMap]);
    private readonly _viewpoints = this.createEntityQuery([NetworkConnection, NetworkViewpoint]);
    private readonly _codec = new NetworkMessageCodec();
    private readonly _message = new NetworkByteWriter();
    private readonly _entries = new NetworkByteWriter();
    private readonly _place = new ViewpointPosition();
    private readonly _reach = new TileReach();
    private readonly _served: ServedMapRow[] = [];
    private readonly _viewedEntities = new Map<number, Entity>();
    private _hasReportedLimit = false;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup, TranslationSystemGroup, AfterPhysicsSystemGroup, TileMapSystem];
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [GhostSendSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
    }

    public onUpdate(): void {
        const {resources, time: {tickCount: tick}} = this.world, server = resources.get(NetworkServer);
        if (tick % ticksPerSnapshotOf(this.world) !== NO_SNAPSHOT_DUE) return;
        const maps = resources.getOrCreate(ServerTileMaps), links = new Set(server.connections.map(({link}) => link));
        this.gather(maps, links);
        if (this._served.length === 0) return;
        for (const connection of server.connections) this.sendTo(connection, maps, tick);
    }

    private gather(maps: ServerTileMaps, links: ReadonlySet<NetworkLink>): void {
        const served = this._served, viewed = this._viewedEntities;
        served.length = 0;
        viewed.clear();
        maps.beginRound();
        this._maps.stream(MAP_ROWS).forEach(({map, settings}) => {
            const row = {served: maps.serve(map as TileMap), settings: {mapId: settings.mapId, radiusUnits: settings.radiusUnits, bytesPerSnapshot: settings.bytesPerSnapshot}};
            row.served.pieces.takeChanges();
            row.served.keepViewersOf(links);
            served.push(row);
        });
        maps.endRound();
        this._viewpoints.stream(VIEWPOINT_ROWS).forEach(({connection, viewpoint}) => viewed.set(connection.id, viewpoint.entity));
    }

    private sendTo({id, link}: NetworkServerConnection, maps: ServerTileMaps, tick: number): void {
        const viewed = this._viewedEntities.get(id);
        if (link.state !== NetworkLinkState.Open || viewed === undefined || !this._place.resolve(this.world, viewed)) return;
        const message = this._message, entries = this._entries;
        message.reset();
        message.varuint(tick);
        let hasEntries = false;
        for (const {served, settings} of this._served) {
            if (!this._reach.look(served.map, this._place.x, this._place.y, settings.radiusUnits)) continue;
            const viewer = served.viewerFor(link, maps.nextViewing), mostBytes = link.maxPayloadBytes - KIND_BYTES - LARGEST_HEADER_BYTES - message.length;
            entries.reset();
            viewer.write(entries, served.pieces, this._reach, settings, tick, mostBytes);
            maps.waitingPieces += viewer.waitingCount;
            if (viewer.entryCount === NO_ENTRIES) {
                if (viewer.waitingCount > 0 && !hasEntries) this.reportLimit(link.maxPayloadBytes);
                continue;
            }
            hasEntries = true;
            message.varuint(settings.mapId);
            message.varuint(viewer.viewing);
            message.varuint(served.pieces.tileKinds);
            message.varuint(viewer.entryCount);
            message.append(entries.bytes());
        }
        if (!hasEntries) return;
        const payload = this._codec.encode({kind: NetworkMessageKind.TilePieces, payload: message.bytes()});
        link.send(payload);
        maps.sentBytes += payload.length;
    }

    private reportLimit(maxPayloadBytes: number): void {
        if (this._hasReportedLimit) return;
        this._hasReportedLimit = true;
        console.error(`TilePieceSendSystem: a piece of a tile map doesn't fit in a message of ${maxPayloadBytes} bytes, so clients wait for it; raise NetworkSettings.maxMessageBytes`);
    }
}
