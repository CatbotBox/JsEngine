import type {SceneJsonValue} from "../../engine/scene";
import {FileContentsCommand} from "./fileUndo";
import {jsonOfStoredValue, jsonOfStoredValues, needsAll, refsInStoredValue, storedValueOf} from "./undoStack";
import type {EntityRefs, EntityValueShape, MergeableCommand, StoredValue, StoredValues, UndoCommand, UndoContext, UndoDirection, UndoWrite} from "./undoStack";
import {componentField} from "./writtenFields";

export interface ResourceFieldChange {
    readonly typeName: string;
    readonly key: string;
    readonly before: SceneJsonValue;
    readonly after: SceneJsonValue;
    readonly entityShape: EntityValueShape;
}

type ChangeSide = "before" | "after";

export class ResourceFieldCommand implements MergeableCommand {
    public constructor(
        public readonly label: string,
        public readonly typeName: string,
        public readonly key: string,
        private readonly before: StoredValue,
        private readonly after: StoredValue,
    ) {
    }

    public static record(refs: EntityRefs, label: string, change: ResourceFieldChange): ResourceFieldCommand {
        return new ResourceFieldCommand(label, change.typeName, change.key, storedValueOf(refs, change.before, change.entityShape), storedValueOf(refs, change.after, change.entityShape));
    }

    public undo(context: UndoContext): Promise<void> {
        return this.apply(context, "before");
    }

    public redo(context: UndoContext): Promise<void> {
        return this.apply(context, "after");
    }

    public mergedWith(later: UndoCommand): UndoCommand | undefined {
        if (!(later instanceof ResourceFieldCommand) || later.typeName !== this.typeName || later.key !== this.key) return undefined;
        return new ResourceFieldCommand(this.label, this.typeName, this.key, this.before, later.after);
    }

    public writes(direction: UndoDirection): readonly UndoWrite[] {
        return [{kind: "resource", field: componentField(this.typeName, this.key)}, ...needsAll(refsInStoredValue(direction === "undo" ? this.before : this.after))];
    }

    private async apply(context: UndoContext, side: ChangeSide): Promise<void> {
        await context.client.request({op: "setResourceField", typeName: this.typeName, key: this.key, value: jsonOfStoredValue(this[side])});
    }
}

export class ResourcePresenceCommand implements UndoCommand {
    public constructor(
        public readonly label: string,
        private readonly typeName: string,
        private readonly fields: StoredValues,
        private readonly presentAfter: boolean,
    ) {
    }

    public undo(context: UndoContext): Promise<void> {
        return this.presentAfter ? this.remove(context) : this.add(context);
    }

    public redo(context: UndoContext): Promise<void> {
        return this.presentAfter ? this.add(context) : this.remove(context);
    }

    public writes(direction: UndoDirection): readonly UndoWrite[] {
        const adding = (direction === "redo") === this.presentAfter;
        const presence: UndoWrite = {kind: "resource", field: this.typeName};
        return adding ? [presence, ...needsAll([...this.fields.values()].flatMap(refsInStoredValue))] : [presence];
    }

    private async add(context: UndoContext): Promise<void> {
        await context.client.request({op: "addResource", typeName: this.typeName, fields: jsonOfStoredValues(this.fields)});
    }

    private async remove(context: UndoContext): Promise<void> {
        await context.client.request({op: "removeResource", typeName: this.typeName});
    }
}

export class DataAssetContentsCommand implements MergeableCommand {
    public constructor(private readonly contents: FileContentsCommand) {
    }

    public get label(): string {
        return this.contents.label;
    }

    public get path(): string {
        return this.contents.path;
    }

    public async undo(context: UndoContext): Promise<void> {
        await this.contents.undo(context);
        await this.reload(context);
    }

    public async redo(context: UndoContext): Promise<void> {
        await this.contents.redo(context);
        await this.reload(context);
    }

    public mergedWith(later: UndoCommand): UndoCommand | undefined {
        if (!(later instanceof DataAssetContentsCommand) || later.path !== this.path) return undefined;
        return new DataAssetContentsCommand(new FileContentsCommand(this.label, this.path, this.contents.before, later.contents.after));
    }

    private async reload(context: UndoContext): Promise<void> {
        await context.client.request({op: "reloadDataAsset", path: this.path});
    }
}
