import {registerImageDecoders} from "../assets/image/decodedImage";
import type {ImageDecoderEntry} from "../assets/image/decodedImage";
import {createSystems} from "../core";
import type {Resource, System, SystemCtor, World} from "../core";
import {directoryFileSource} from "../platform/directoryFileSource";
import type {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {dataAssetsOf} from "../scene/dataAssets";
import type {ResourceSchema} from "../scene/fieldSchema";
import {SceneManager} from "../scene/sceneManager";
import type {SceneActivation, SceneHandle, SceneLoadMode} from "../scene/sceneManager";
import {AssetFiles} from "./assetFiles";
import type {ProjectResourceBinding} from "./projectManifest";
import {createProjectSchemaRegistry} from "./projectSchemas";
import type {GameOptions, GameSplash, ShownSplashScreen, StartedGame} from "./startGameTypes";
import {errorText} from "../debugging/errorText";

const START_SCENE_LOAD_MODE: SceneLoadMode = "single";
const DEFAULT_START_SCENE_ACTIVATION: SceneActivation = "onCommandBufferPlayback";
const NO_RESOURCES: readonly ProjectResourceBinding[] = [];
const NO_SYSTEMS: readonly SystemCtor<System>[] = [];
const NO_IMAGE_DECODERS: readonly ImageDecoderEntry[] = [];
const NO_START_SCENE: SceneHandle | undefined = undefined;

function bindingLabel(index: number): string {
    return `resources[${index}]`;
}

function ignore(): void {
}

function requireResourceSchema(registry: ComponentSchemaRegistry, binding: ProjectResourceBinding, index: number): ResourceSchema {
    const schema = registry.resourceByName(binding.type);
    if (schema === undefined) throw new Error(`${bindingLabel(index)}: the resource type "${binding.type}" for "${binding.path}" is not registered`);
    return schema;
}

async function loadResources(world: World, scenes: SceneManager, registry: ComponentSchemaRegistry, bindings: readonly ProjectResourceBinding[]): Promise<void> {
    if (bindings.length === 0) return;
    const schemas = bindings.map((binding, index) => requireResourceSchema(registry, binding, index));
    await scenes.preloadAssets(bindings.map(binding => ({kind: binding.type, path: binding.path})));
    const dataAssets = dataAssetsOf(world, registry);
    const loaded: Resource[] = bindings.map((binding, index) => {
        try {
            return dataAssets.load(binding.path, schemas[index].ctor);
        } catch (error) {
            throw new Error(`${bindingLabel(index)}: could not load the ${binding.type} data asset "${binding.path}": ${errorText(error)}`);
        }
    });
    for (const resource of loaded) world.resources.insert(resource);
}

function startSceneOf({hostStartScene, startScene}: GameOptions): string | undefined {
    return hostStartScene ?? startScene;
}

function gameSplashOf(options: GameOptions): GameSplash | undefined {
    return typeof options.splash === "object" ? options.splash : undefined;
}

async function startPlaying(world: World, scenes: SceneManager, options: GameOptions): Promise<SceneHandle | undefined> {
    createSystems(world, options.systems ?? NO_SYSTEMS, options.networkRoles);
    const startScene = startSceneOf(options);
    if (startScene === undefined) return NO_START_SCENE;
    const prepared = await scenes.prepare(startScene);
    return scenes.loadPrepared(prepared, {mode: START_SCENE_LOAD_MODE, activation: options.startSceneActivation ?? DEFAULT_START_SCENE_ACTIVATION}).handle;
}

function startPlayingAfterSplash(shown: ShownSplashScreen, startable: Promise<unknown>, startPlayingNow: () => Promise<SceneHandle | undefined>): Promise<SceneHandle | undefined> {
    startable.catch(ignore);
    const started = shown.ended.then(() => startable).then(startPlayingNow).finally(() => shown.remove());
    started.catch(error => console.error(`The game could not start after its splash screen: ${errorText(error)}`));
    return started;
}

export async function startGame(world: World, options: GameOptions): Promise<StartedGame> {
    const splash = gameSplashOf(options);
    if (splash === undefined && options.ready !== undefined) await options.ready;
    registerImageDecoders(options.imageDecoders ?? NO_IMAGE_DECODERS);
    const registry = createProjectSchemaRegistry(options);
    const scenes = new SceneManager(world, registry, {
        files: options.directory === undefined ? undefined : directoryFileSource(world.platform.files, options.directory),
        preload: options.preload,
        unknownComponentTypes: options.unknownComponentTypes,
        schemaChanges: options.schemaChanges,
    });
    if (options.files !== undefined) world.resources.insert(new AssetFiles(options.files));
    await loadResources(world, scenes, registry, options.resources ?? NO_RESOURCES);
    const shown = splash === undefined ? undefined : await splash.show(world, splash.settings, scenes, options);
    if (shown === undefined) {
        if (options.ready !== undefined) await options.ready;
        const startScene = await startPlaying(world, scenes, options);
        return {registry, scenes, startScene, startSceneLoaded: Promise.resolve(startScene), splashShown: false};
    }
    const startScenePath = startSceneOf(options);
    const prefetched = startScenePath === undefined ? Promise.resolve() : scenes.prefetch(startScenePath);
    const startable = Promise.all([prefetched, options.ready]);
    return {registry, scenes, startScene: NO_START_SCENE, startSceneLoaded: startPlayingAfterSplash(shown, startable, () => startPlaying(world, scenes, options)), splashShown: true};
}
