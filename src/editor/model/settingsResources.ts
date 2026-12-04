import type {SceneJsonValue} from "../../engine/scene";
import type {EditorMode, EditorResourceDetails, SetFieldResult} from "../editorProtocol";
import {isHiddenResource} from "./componentVisibility";
import type {EditorWorkspace} from "./editorWorkspace";
import type {UndoStack} from "./undoStack";

export type SettingsWorkspace = Pick<EditorWorkspace, "request" | "resourceSchemas" | "setResourceField" | "addResource" | "removeResource" | "undo" | "mode" | "closed" | "reportError">;

export interface SettingsStateChange {
    readonly refresh: boolean;
    readonly modeChanged: boolean;
}

const NO_DEPTH = -1;

function byName(a: string, b: string): number {
    return a.localeCompare(b);
}

export class SettingsResources {
    private editGeneration = 0;
    private shownHistory: UndoStack | undefined;
    private shownDepth = NO_DEPTH;
    private shownMode: EditorMode | undefined;

    public constructor(public readonly workspace: SettingsWorkspace) {
    }

    public followState(): SettingsStateChange {
        const workspace = this.workspace;
        const history = workspace.undo;
        const historyMoved = history !== this.shownHistory || history.depth !== this.shownDepth;
        this.shownHistory = history;
        this.shownDepth = history.depth;
        const modeChanged = workspace.mode !== this.shownMode;
        this.shownMode = workspace.mode;
        return {refresh: historyMoved || modeChanged, modeChanged};
    }

    public async read(): Promise<readonly EditorResourceDetails[] | undefined> {
        const workspace = this.workspace;
        if (workspace.closed) return undefined;
        const generation = this.editGeneration;
        try {
            const listed = await workspace.request({op: "listSettings"});
            const shown = listed.resources.filter(resource => !isHiddenResource(workspace.resourceSchemas.get(resource.typeName)));
            const details = await Promise.all(shown.map(resource => this.detailsOf(resource.typeName)));
            if (generation !== this.editGeneration) return undefined;
            return details.filter((entry): entry is EditorResourceDetails => entry !== undefined);
        } catch (error) {
            workspace.reportError(error);
            return undefined;
        }
    }

    public setField(typeName: string, key: string, value: SceneJsonValue, coalesceKey: string | undefined): Promise<SetFieldResult | undefined> {
        this.editGeneration++;
        return this.workspace.setResourceField(typeName, key, value, coalesceKey);
    }

    public add(typeName: string): Promise<boolean> {
        this.editGeneration++;
        return this.workspace.addResource(typeName);
    }

    public remove(typeName: string): Promise<boolean> {
        this.editGeneration++;
        return this.workspace.removeResource(typeName);
    }

    public async addableTypeNames(): Promise<string[]> {
        const workspace = this.workspace;
        const listed = await workspace.request({op: "listSettings"});
        const present = new Set(listed.resources.map(resource => resource.typeName));
        return [...workspace.resourceSchemas.values()]
            .filter(schema => !isHiddenResource(schema) && !present.has(schema.typeName))
            .map(schema => schema.typeName)
            .sort(byName);
    }

    private async detailsOf(typeName: string): Promise<EditorResourceDetails | undefined> {
        try {
            return await this.workspace.request({op: "getResource", typeName});
        } catch {
            return undefined;
        }
    }
}
