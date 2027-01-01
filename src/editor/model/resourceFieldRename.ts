import type {UndoCommand, UndoContext, UndoDirection, UndoWrite} from "./undoStack";

export interface FieldRename {
    readonly from: string;
    readonly to: string;
}

export interface ResourceFieldRename extends FieldRename {
    readonly path: string;
    readonly type: string;
}

export interface ResourceFieldReferences {
    renameField(rename: ResourceFieldRename): Promise<void>;
}

export class RenameResourceFieldCommand implements UndoCommand {
    public constructor(private readonly fileEdit: UndoCommand, private readonly rename: ResourceFieldRename, private readonly references: ResourceFieldReferences) {
    }

    public get label(): string {
        return this.fileEdit.label;
    }

    public async undo(context: UndoContext): Promise<void> {
        const {rename} = this;
        await this.fileEdit.undo(context);
        await this.references.renameField({...rename, from: rename.to, to: rename.from});
    }

    public async redo(context: UndoContext): Promise<void> {
        await this.fileEdit.redo(context);
        await this.references.renameField(this.rename);
    }

    public writes(direction: UndoDirection): readonly UndoWrite[] {
        return this.fileEdit.writes?.(direction) ?? [];
    }
}
