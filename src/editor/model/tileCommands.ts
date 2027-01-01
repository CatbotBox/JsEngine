import type {Command} from "./commandRegistry";
import {recordOf} from "./recordOf";
import {PAINT_MODES, paintProblem} from "./tilePaint";
import type {PaintMode} from "./tilePaint";
import type {WorkspaceCommandScope} from "./workspaceCommandScope";

export type TileCommands = Readonly<Record<PaintMode, Command<void>>>;

export const TILES_CATEGORY = "Tiles";
export const PAINT_MODE_LABELS: Readonly<Record<PaintMode, string>> = {brush: "Brush", eraser: "Eraser", rectangle: "Rectangle", fill: "Fill"};

export function registerTileCommands(scope: WorkspaceCommandScope): TileCommands {
    return recordOf(PAINT_MODES, mode => scope.action(`tiles.${mode}`, TILES_CATEGORY, PAINT_MODE_LABELS[mode], workspace => {
        workspace.setTool("paint");
        workspace.tilePaint.setMode(mode);
    }, {
        checked: () => scope.workspaceOrNone()?.tilePaint.mode === mode,
        disabledReason: scope.whenOpen(paintProblem),
    }));
}
