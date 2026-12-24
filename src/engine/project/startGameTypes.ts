import type {ImageDecoderEntry} from "../assets/image/decodedImage";
import type {NetworkRoles, System, SystemCtor, World} from "../core";
import type {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import type {SceneActivation, SceneHandle, SceneManager, ScenePreload} from "../scene/sceneManager";
import type {SchemaChangePolicy} from "../scene/schemaChanges";
import type {SchemaEntry} from "../scene/schemaEntries";
import type {UnknownComponentTypePolicy} from "../scene/sceneLoadPlan";
import type {ProjectAssetFiles} from "./assetFiles";
import type {HostedProjectTable} from "../hostedWorlds/hostedProjects";
import type {ProjectResourceBinding} from "./projectManifest";
import type {NO_SPLASH, ProjectSplash} from "./projectSplash";

export interface ShownSplashScreen {
    readonly ended: Promise<void>;

    remove(): void;
}

export type ShowGameSplash = (world: World, settings: ProjectSplash, scenes: SceneManager, host: GameHost) => Promise<ShownSplashScreen | undefined>;

export interface GameSplash {
    readonly settings: ProjectSplash;
    readonly show: ShowGameSplash;
}

export interface GameHost {
    readonly directory?: string;
    readonly preload?: ScenePreload;
    readonly files?: ProjectAssetFiles;
    readonly unknownComponentTypes?: UnknownComponentTypePolicy;
    readonly schemaChanges?: SchemaChangePolicy;
    readonly hostSchemas?: readonly SchemaEntry[];
    readonly networkRoles?: NetworkRoles;
    readonly splash?: GameSplash | typeof NO_SPLASH;
    readonly ready?: Promise<void>;
    readonly hostStartScene?: string;
}

export interface GameOptions extends GameHost {
    readonly schemas?: readonly SchemaEntry[];
    readonly imageDecoders?: readonly ImageDecoderEntry[];
    readonly systems?: readonly SystemCtor<System>[];
    readonly resources?: readonly ProjectResourceBinding[];
    readonly startScene?: string;
    readonly startSceneActivation?: SceneActivation;
}

export interface ProjectHost extends GameHost {
    readonly backendSystems?: readonly SystemCtor<System>[];
    readonly hostedProjects?: HostedProjectTable;
}

export interface StartedGame {
    readonly registry: ComponentSchemaRegistry;
    readonly scenes: SceneManager;
    readonly startScene: SceneHandle | undefined;
    readonly startSceneLoaded: Promise<SceneHandle | undefined>;
    readonly splashShown: boolean;
}

export type StartProject = (world: World, host?: ProjectHost) => Promise<StartedGame>;
