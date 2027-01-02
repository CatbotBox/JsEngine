import {BeforeTranslationSystemGroup} from "../../core/beforeTranslationSystemGroup";
import {NetworkRoles} from "../../core/networkRoles";
import {System} from "../../core/system";
import type {SystemCtor} from "../../core/system";
import {ClientGhosts} from "../../network/clientGhosts";
import {GhostInterpolationSystem} from "../../network/ghostInterpolationSystem";
import {GhostReceiveSystem} from "../../network/ghostReceiveSystem";
import {NetworkClient, NetworkClientState} from "../../network/networkClient";
import {MalformedNetworkMessageError} from "../../network/networkMessages";
import {NetworkClientSystem} from "../../network/networkSystems";
import {PredictionTick} from "../../network/predictionTick";
import {TileMap} from "../tileMap";
import type {ClientTileMap} from "./clientTileMap";
import {ClientTileMaps} from "./clientTileMaps";
import {NetworkTileMap} from "./networkTileMap";
import {TilePieceReader} from "./tilePieceCodec";
import type {IndexedTile, TilePieceSink} from "./tilePieceCodec";

const MAP_ROWS = {read: {settings: NetworkTileMap}, write: {map: TileMap}};

class TilePieceApplier implements TilePieceSink {
    public tick = 0;
    private _into!: ClientTileMap;

    public constructor(private readonly _maps: ClientTileMaps) {
    }

    public map(mapId: number, viewing: number, tileKinds: number): void {
        const into = this._into = this._maps.withId(mapId), ownKinds = into.mapOrNone?.tileSet?.tiles.length;
        if (ownKinds !== undefined && ownKinds !== tileKinds) throw new MalformedNetworkMessageError(`the server's tile map ${mapId} has ${tileKinds} kinds of tiles and this one ${ownKinds}`);
        into.startViewing(viewing);
    }

    public forgotten(column: number, row: number): void {
        this._into.forget(column, row);
    }

    public whole(column: number, row: number, tiles: Uint16Array): void {
        this._into.receiveWhole(column, row, tiles, this.tick);
    }

    public changed(column: number, row: number, tiles: readonly IndexedTile[]): void {
        if (!this._into.receiveChanges(column, row, tiles)) throw new MalformedNetworkMessageError(`received changes of the tile piece ${column}, ${row} before the piece`);
    }
}

export class TilePieceReceiveSystem extends System {
    private readonly _shownMaps = this.createEntityQuery([TileMap, NetworkTileMap]);
    private readonly _reader = new TilePieceReader();
    private readonly _mapsById = new Map<number, TileMap>();
    private _maps!: ClientTileMaps;
    private _applier!: TilePieceApplier;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [NetworkClientSystem, GhostReceiveSystem];
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [GhostInterpolationSystem, BeforeTranslationSystemGroup];
    }

    protected override onCreate(): void {
        const {resources} = this.world;
        this.requireResourceForUpdate(NetworkClient);
        this._maps = resources.getOrCreate(ClientTileMaps);
        this._applier = new TilePieceApplier(this._maps);
        resources.getOrCreate(PredictionTick).onStepStarted(tick => this._maps.dropPredictedFrom(tick));
    }

    public onUpdate(): void {
        const {resources} = this.world, client = resources.get(NetworkClient);
        if (client.state === NetworkClientState.Disconnected) {
            this._maps.leaveAll();
            return;
        }
        if (client.state !== NetworkClientState.Connected) return;
        this._mapsById.clear();
        this._shownMaps.stream(MAP_ROWS).consume(({settings, map}) => void this._mapsById.set(settings.mapId, map as TileMap));
        this._maps.showOn(this._mapsById);
        try {
            for (const body of client.receivedTilePieces) {
                this._applier.tick = this._reader.tickOf(body);
                this._reader.read(body, this._applier);
            }
        } catch (error) {
            if (!(error instanceof MalformedNetworkMessageError)) throw error;
            client.closeWithMalformedMessage(error.message);
        }
        this._maps.answeredUpTo(resources.tryGet(ClientGhosts)?.newestServerTick ?? 0);
    }
}
