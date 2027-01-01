import {tilesPutBack} from "../../engine/tileMaps/tilePainting";
import type {ReplacedRun, TileRun} from "../../engine/tileMaps/tilePainting";
import {handleOf, needsAll} from "./undoStack";
import type {EntityRef, MergeableCommand, UndoCommand, UndoContext, UndoWrite} from "./undoStack";

export class TilesCommand implements MergeableCommand {
    public constructor(public readonly label: string, private readonly ref: EntityRef, public readonly replaced: readonly ReplacedRun[]) {
    }

    public undo(context: UndoContext): Promise<void> {
        return this.paint(context, tilesPutBack(this.replaced));
    }

    public redo(context: UndoContext): Promise<void> {
        return this.paint(context, this.replaced);
    }

    public mergedWith(later: UndoCommand): UndoCommand | undefined {
        return later instanceof TilesCommand && later.ref === this.ref ? new TilesCommand(this.label, this.ref, [...this.replaced, ...later.replaced]) : undefined;
    }

    public writes(): readonly UndoWrite[] {
        return needsAll([this.ref]);
    }

    private async paint({client}: UndoContext, runs: readonly TileRun[]): Promise<void> {
        await client.request({op: "paintTiles", entity: handleOf(this.ref), runs});
    }
}
