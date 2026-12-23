import type {World} from "../../core";
import {errorText} from "../../debugging/errorText";
import {AssetFiles} from "../../project/assetFiles";
import {DataAssets} from "../../scene/dataAssets";
import {UiFontTextSystem} from "./uiFontTextSystem";

interface FontFaceDescriptors {
    readonly weight?: string;
    readonly style?: string;
}

export interface FontFaceFile extends FontFaceDescriptors {
    readonly family: string;
    readonly path: string;
}

export interface LoadableFontFace {
    load(): Promise<unknown>;
}

export interface FontFaceRegistry {
    add(face: LoadableFontFace): unknown;
}

export interface FontFaceScope {
    readonly FontFace?: new (family: string, source: Uint8Array, descriptors: FontFaceDescriptors) => LoadableFontFace;
    readonly fonts?: FontFaceRegistry;
    readonly document?: {readonly fonts?: FontFaceRegistry};
}

type FontFaceCtor = NonNullable<FontFaceScope["FontFace"]>;

const LOADS_BY_REGISTRY = new WeakMap<FontFaceRegistry, Map<string, Promise<void>>>();

async function readFontFile(world: World, path: string): Promise<Uint8Array> {
    const resources = world.resources, files = resources.tryGet(DataAssets)?.assets.loadOptions.files ?? world.platform.files;
    try {
        await resources.tryGet(AssetFiles)?.files.ensureLoaded([path]);
        return files.readBytes(path);
    } catch (error) {
        throw new Error(`Font file "${path}" could not be read: ${errorText(error)}`);
    }
}

async function registerFontFile(world: World, FontFace: FontFaceCtor, registry: FontFaceRegistry, {family, path, weight, style}: FontFaceFile): Promise<void> {
    const bytes = await readFontFile(world, path);
    try {
        const face = new FontFace(family, bytes, {weight, style});
        await face.load();
        registry.add(face);
    } catch (error) {
        throw new Error(`Font file "${path}" could not be loaded as the family "${family}": ${errorText(error)}`);
    }
}

function registeredOnce(world: World, FontFace: FontFaceCtor, registry: FontFaceRegistry, file: FontFaceFile): Promise<void> {
    let loads = LOADS_BY_REGISTRY.get(registry);
    if (loads === undefined) LOADS_BY_REGISTRY.set(registry, loads = new Map());
    const key = JSON.stringify([file.family, file.path, file.weight, file.style]), startedLoads = loads;
    const started = startedLoads.get(key);
    if (started !== undefined) return started;
    const load = registerFontFile(world, FontFace, registry, file);
    startedLoads.set(key, load);
    load.catch(() => startedLoads.delete(key));
    return load;
}

export async function loadFontFiles(world: World, files: readonly FontFaceFile[], scope: FontFaceScope = globalThis as unknown as FontFaceScope): Promise<void> {
    const FontFace = scope.FontFace, registry = scope.fonts ?? scope.document?.fonts;
    if (FontFace === undefined || registry === undefined) return;
    const loads = await Promise.allSettled(files.map(file => registeredOnce(world, FontFace, registry, file)));
    world.tryGetSystem(UiFontTextSystem)?.reloadFaces();
    for (const load of loads) if (load.status === "rejected") throw load.reason;
}
