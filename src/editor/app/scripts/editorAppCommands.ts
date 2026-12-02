import type {Entity} from "@jsengine/engine/core";
import {registerAssetCommands} from "../../model/assetCommands";
import type {AssetCommands, ProjectOperations} from "../../model/assetCommands";
import {CommandRegistry} from "../../model/commandRegistry";
import type {Command} from "../../model/commandRegistry";
import {registerComponentCommands} from "../../model/componentCommands";
import type {ComponentCommands} from "../../model/componentCommands";
import {registerEditCommands} from "../../model/editCommands";
import type {EditCommands} from "../../model/editCommands";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {registerEntityCommands} from "../../model/entityCommands";
import type {EntityCommands} from "../../model/entityCommands";
import {registerPrefabCommands} from "../../model/prefabCommands";
import type {PrefabCommands} from "../../model/prefabCommands";
import {registerSceneCommands} from "../../model/sceneCommands";
import type {SceneCommands} from "../../model/sceneCommands";
import {setStartSceneCommand} from "../../model/startSceneCommand";
import {WorkspaceCommandScope} from "../../model/workspaceCommandScope";

export const NO_HISTORY_PANEL_REASON = "The editor app has no History panel yet";
export const NO_SCENE_VIEW_REASON = "The editor app has no Scene view yet";
export const NO_PREFERENCES_REASON = "The editor app has no Preferences yet";

const NO_TEXT_SELECTION = false;
const ENTITY_KEYS_FOCUSED = true;

export interface EditorAppFileCommands {
    readonly setStartScene: Command<string | undefined>;
}

export class EditorAppCommands {
    public readonly registry = new CommandRegistry();
    public readonly file: EditorAppFileCommands;
    public readonly scene: SceneCommands;
    public readonly edit: EditCommands;
    public readonly entity: EntityCommands;
    public readonly component: ComponentCommands;
    public readonly prefab: PrefabCommands;
    public readonly assets: AssetCommands;
    public renameRequest: Entity | undefined = undefined;
    public entityKeysFocused = ENTITY_KEYS_FOCUSED;

    public constructor(workspaceOrNone: () => EditorWorkspace | undefined, projectOrNone: () => ProjectOperations | undefined) {
        const scope = new WorkspaceCommandScope(this.registry, workspaceOrNone);
        this.file = {setStartScene: setStartSceneCommand(scope)};
        this.scene = registerSceneCommands(scope);
        this.edit = registerEditCommands(scope, {
            showHistory: {plannedReason: NO_HISTORY_PANEL_REASON},
            frameSelection: {plannedReason: NO_SCENE_VIEW_REASON},
            openPreferences: {plannedReason: NO_PREFERENCES_REASON},
            beginRename: entity => this.renameRequest = entity,
            textSelected: () => NO_TEXT_SELECTION,
            entityKeysFocused: () => this.entityKeysFocused,
        });
        this.entity = registerEntityCommands(scope);
        this.component = registerComponentCommands(scope);
        this.prefab = registerPrefabCommands(scope);
        this.assets = registerAssetCommands(scope, projectOrNone);
    }
}
