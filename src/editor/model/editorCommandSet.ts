import type {AssetCommands} from "./assetCommands";
import type {CommandRegistry} from "./commandRegistry";
import type {ComponentCommands} from "./componentCommands";
import type {EditCommands} from "./editCommands";
import type {EntityCommands} from "./entityCommands";
import type {FileCommands} from "./fileCommands";
import type {HelpCommands} from "./helpCommands";
import type {ParticleCommands} from "./particleCommands";
import type {PlayCommands} from "./playCommands";
import type {PrefabCommands} from "./prefabCommands";
import type {SceneCommands} from "./sceneCommands";
import type {TileCommands} from "./tileCommands";
import type {ToolCommands} from "./toolCommands";
import type {ViewCommands} from "./viewCommands";
import type {WindowCommands} from "./windowCommands";

export interface EditorCommands {
    readonly registry: CommandRegistry;
    readonly file: FileCommands;
    readonly scene: SceneCommands;
    readonly edit: EditCommands;
    readonly assets: AssetCommands;
    readonly entity: EntityCommands;
    readonly play: PlayCommands;
    readonly particles: ParticleCommands;
    readonly tiles: TileCommands;
    readonly tools: ToolCommands;
    readonly view: ViewCommands;
    readonly window: WindowCommands;
    readonly help: HelpCommands;
    readonly component: ComponentCommands;
    readonly prefab: PrefabCommands;
}
