import {NetworkByteWriter} from "../../network/networkBytes";
import {cellOf, columnOfCell, rowOfCell} from "../tilePiece";
import type {NetworkTileMap} from "./networkTileMap";
import type {ServerTilePieces} from "./serverTilePieces";
import {writeForgottenPiece} from "./tilePieceCodec";
import type {TileReach} from "./tileReach";

interface WaitingEntry {
    readonly key: number;
    readonly distance: number;
    readonly bytes: Uint8Array;
}

function nearestFirst(a: WaitingEntry, b: WaitingEntry): number {
    return a.distance - b.distance || a.key - b.key;
}

export class TileViewer {
    public entryCount = 0;
    public waitingCount = 0;
    private readonly _sentTicks = new Map<number, number>();
    private readonly _behind = new Set<number>();

    public constructor(public readonly viewing: number) {
    }

    public hasReceived(pieceColumn: number, pieceRow: number, ackedTick: number): boolean {
        const sentTick = this._sentTicks.get(cellOf(pieceColumn, pieceRow));
        return sentTick !== undefined && sentTick <= ackedTick;
    }

    public write(writer: NetworkByteWriter, pieces: ServerTilePieces, reach: TileReach, {bytesPerSnapshot}: Pick<NetworkTileMap, "bytesPerSnapshot">, tick: number, mostBytes: number): void {
        this.entryCount = 0;
        this.forgetLeftBehind(writer, reach, mostBytes);
        const waiting = this.waitingEntries(pieces, reach).sort(nearestFirst), firstPieceByte = writer.length;
        let next = 0;
        for (; next < waiting.length; next++) {
            const {key, bytes} = waiting[next], length = writer.length + bytes.length;
            if (length > mostBytes || next > 0 && length - firstPieceByte > bytesPerSnapshot) break;
            writer.append(bytes);
            this.entryCount++;
            this._behind.delete(key);
            if (!this._sentTicks.has(key)) this._sentTicks.set(key, tick);
        }
        this.waitingCount = waiting.length - next;
        for (; next < waiting.length; next++) if (this._sentTicks.has(waiting[next].key)) this._behind.add(waiting[next].key);
    }

    private forgetLeftBehind(writer: NetworkByteWriter, reach: TileReach, mostBytes: number): void {
        for (const key of this._sentTicks.keys()) {
            const column = columnOfCell(key), row = rowOfCell(key);
            if (!reach.isLeftBehind(column, row)) continue;
            const before = writer.length;
            writeForgottenPiece(writer, column, row);
            if (writer.length > mostBytes) {
                writer.cutTo(before);
                return;
            }
            this.entryCount++;
            this._sentTicks.delete(key);
            this._behind.delete(key);
        }
    }

    private waitingEntries(pieces: ServerTilePieces, reach: TileReach): WaitingEntry[] {
        const waiting: WaitingEntry[] = [];
        for (const {column, row, distance} of reach.within()) {
            const key = cellOf(column, row);
            if (!this._sentTicks.has(key)) waiting.push({key, distance, bytes: pieces.wholePiece(column, row)});
        }
        for (const key of this._behind) {
            const column = columnOfCell(key), row = rowOfCell(key);
            waiting.push({key, distance: reach.distanceTo(column, row), bytes: pieces.wholePiece(column, row)});
        }
        for (const {column, row, key, bytes} of pieces.changes) {
            if (this._sentTicks.has(key) && !this._behind.has(key)) waiting.push({key, distance: reach.distanceTo(column, row), bytes});
        }
        return waiting;
    }
}
