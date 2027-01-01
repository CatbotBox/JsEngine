import {tilesPutBack} from "../../engine/tileMaps/tilePainting";
import type {ReplacedRun, TileRun} from "../../engine/tileMaps/tilePainting";
import type {TileRectangle} from "../../engine/tileMaps/tileRectangle";
import {handleOf, needsAll} from "./undoStack";
import type {EntityRef, MergeableCommand, UndoCommand, UndoContext, UndoWrite} from "./undoStack";

export class TilesCommand implements MergeableCommand {
    public constructor(public readonly label: string, private readonly ref: EntityRef, public readonly replaced: readonly ReplacedRun[], private readonly sizeBefore: TileRectangle | undefined) {
    }

    public undo(context: UndoContext): Promise<void> {
        return this.paint(context, tilesPutBack(this.replaced), this.sizeBefore);
    }

    public redo(context: UndoContext): Promise<void> {
        return this.paint(context, this.replaced, undefined);
    }

    public mergedWith(later: UndoCommand): UndoCommand | undefined {
        if (!(later instanceof TilesCommand) || later.ref !== this.ref) return undefined;
        return new TilesCommand(this.label, this.ref, [...this.replaced, ...later.replaced], this.sizeBefore ?? later.sizeBefore);
    }

    public writes(): readonly UndoWrite[] {
        return needsAll([this.ref]);
    }

    private async paint({client}: UndoContext, runs: readonly TileRun[], sizeOrNone: TileRectangle | undefined): Promise<void> {
        await client.request({op: "paintTiles", entity: handleOf(this.ref), runs, ...sizeOrNone === undefined ? {} : {size: sizeOrNone}});
    }
}
