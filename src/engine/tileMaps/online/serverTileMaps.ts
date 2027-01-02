import {Resource} from "../../core/resource";
import type {NetworkLink} from "../../network/networkLink";
import type {NetworkServerConnection} from "../../network/networkServer";
import type {TileMap} from "../tileMap";
import type {TileKnowledge} from "../tileSlide";
import {ServerTilePieces} from "./serverTilePieces";
import {TileViewer} from "./tileViewer";

const FIRST_VIEWING = 1;

export class ServedTileMap {
    public readonly pieces: ServerTilePieces;
    public seenRound = 0;
    private readonly _viewers = new Map<NetworkLink, TileViewer>();

    public constructor(public readonly map: TileMap) {
        this.pieces = new ServerTilePieces(map);
    }

    public viewerOrNone(link: NetworkLink): TileViewer | undefined {
        return this._viewers.get(link);
    }

    public viewerFor(link: NetworkLink, viewing: () => number): TileViewer {
        let viewer = this._viewers.get(link);
        if (viewer === undefined) this._viewers.set(link, viewer = new TileViewer(viewing()));
        return viewer;
    }

    public keepViewersOf(links: ReadonlySet<NetworkLink>): void {
        for (const link of this._viewers.keys()) if (!links.has(link)) this._viewers.delete(link);
    }
}

class ReceivedTiles implements TileKnowledge {
    public constructor(private readonly _served: ServedTileMap, private readonly _connection: NetworkServerConnection) {
    }

    public isKnown(pieceColumn: number, pieceRow: number): boolean {
        const {link, inputs} = this._connection;
        return this._served.viewerOrNone(link)?.hasReceived(pieceColumn, pieceRow, inputs.stage.ackedSnapshotTick) === true;
    }
}

export class ServerTileMaps extends Resource {
    public sentBytes = 0;
    public waitingPieces = 0;
    private readonly _served = new Map<TileMap, ServedTileMap>();
    private _round = 0;
    private _nextViewing = FIRST_VIEWING;

    public readonly nextViewing = (): number => this._nextViewing++;

    public beginRound(): void {
        this._round++;
        this.waitingPieces = 0;
    }

    public endRound(): void {
        for (const [map, served] of this._served) if (served.seenRound !== this._round) this._served.delete(map);
    }

    public serve(map: TileMap): ServedTileMap {
        let served = this._served.get(map);
        if (served === undefined) this._served.set(map, served = new ServedTileMap(map));
        served.seenRound = this._round;
        return served;
    }

    public knowledgeOf(map: TileMap, connection: NetworkServerConnection): TileKnowledge | undefined {
        const served = this._served.get(map);
        return served === undefined ? undefined : new ReceivedTiles(served, connection);
    }
}
