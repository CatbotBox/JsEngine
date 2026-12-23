import type {ExistenceCommand} from "./existenceCommand";
import type {UndoCommand, UndoContext, UndoDirection, UndoWrite} from "./undoStack";

export interface PrefabTexts {
    readonly sourcePath: string;
    readonly beforeOrNone: string | undefined;
    readonly after: string;
}

export interface ReplacedInstances {
    readonly before: ExistenceCommand;
    readonly after: ExistenceCommand;
}

export class ApplyPrefabCommand implements UndoCommand {
    public constructor(public readonly label: string, private readonly file: UndoCommand, private readonly texts: PrefabTexts, private readonly instances: ReplacedInstances) {
    }

    public async undo(context: UndoContext): Promise<void> {
        await this.file.undo(context);
        await this.instances.after.undo(context);
        if (this.texts.beforeOrNone !== undefined) await this.usePrefab(context, this.texts.beforeOrNone);
        await this.instances.before.undo(context);
    }

    public async redo(context: UndoContext): Promise<void> {
        await this.file.redo(context);
        await this.instances.before.redo(context);
        await this.usePrefab(context, this.texts.after);
        await this.instances.after.redo(context);
    }

    public writes(direction: UndoDirection): readonly UndoWrite[] {
        return [...this.instances.before.writes(direction), ...this.instances.after.writes(direction)];
    }

    private async usePrefab({client}: UndoContext, documentText: string): Promise<void> {
        await client.request({op: "updatePrefabInstances", sourcePath: this.texts.sourcePath, documentText});
    }
}
