import {registerBuiltinImageDecoders} from "@jsengine/engine/assets";
import type {Resource} from "@jsengine/engine/core";
import type {FileSource, Inflate} from "@jsengine/engine/platform";
import {DataAssets, preloadAssetReferences} from "@jsengine/engine/scene";
import type {ComponentSchemaRegistry} from "@jsengine/engine/scene";
import type {ProjectFileSystem} from "../../project/projectFileSystem";

const TOLERATES_OTHER_SCHEMAS = {schemaChanges: "report"} as const;

class FetchedFiles implements FileSource {
    private readonly _fetched = new Map<string, Uint8Array>();
    private readonly _askedFor = new Set<string>();

    public constructor(private readonly files: ProjectFileSystem, private readonly listed: ReadonlySet<string>) {
    }

    public exists(path: string): boolean {
        return this._fetched.has(path) || this.listed.has(path);
    }

    public has(path: string): boolean {
        return this._fetched.has(path);
    }

    public readBytes(path: string): Uint8Array {
        const bytes = this._fetched.get(path);
        if (bytes !== undefined) return bytes;
        if (!this.exists(path)) throw new Error(`${path} does not exist`);
        this._askedFor.add(path);
        throw new Error(`${path} is not loaded`);
    }

    public readText(path: string): string {
        return new TextDecoder().decode(this.readBytes(path));
    }

    public put(path: string, text: string): void {
        this._fetched.set(path, new TextEncoder().encode(text));
    }

    public takeAskedFor(): readonly string[] {
        const paths = [...this._askedFor];
        this._askedFor.clear();
        return paths;
    }

    public readonly fetch = async (paths: readonly string[]): Promise<void> => {
        await Promise.all(paths.filter(path => !this._fetched.has(path) && this.listed.has(path)).map(async path => void this._fetched.set(path, await this.files.read(path))));
    };
}

export interface DraftAsset {
    readonly path: string;
    readonly type: string;
}

interface LoadedFrom {
    readonly files: FetchedFiles;
    readonly assets: DataAssets;
}

export class DraftAssetLoader {
    private _from: Promise<LoadedFrom> | undefined;
    private _used: FetchedFiles | undefined;
    private _loads = 0;

    public constructor(private readonly files: ProjectFileSystem, private readonly asset: DraftAsset, private readonly registry: ComponentSchemaRegistry, private readonly inflate: Inflate) {
        registerBuiltinImageDecoders();
    }

    public async load(text: string): Promise<Resource | undefined> {
        const load = ++this._loads;
        try {
            const from = await (this._from ??= this.startAnew()), {files} = from, {path, type} = this.asset;
            if (load !== this._loads) return undefined;
            files.put(path, text);
            await preloadAssetReferences([{kind: type, path}], this.registry, files, files.fetch);
            if (load !== this._loads) return undefined;
            const asset = await this.loadFrom(from);
            return load === this._loads ? asset : undefined;
        } catch (error) {
            if (load !== this._loads) return undefined;
            this._from = undefined;
            throw error;
        }
    }

    public forgetChanged(paths: readonly string[]): boolean {
        const used = this._used;
        if (used === undefined || !paths.some(path => path !== this.asset.path && (used.has(path) || !used.exists(path)))) return false;
        this._from = undefined;
        return true;
    }

    private async loadFrom({files, assets}: LoadedFrom): Promise<Resource | undefined> {
        const {path} = this.asset;
        while (true) {
            try {
                return assets.isLoaded(path) ? assets.reload(path) : assets.load(path);
            } catch (error) {
                const paths = files.takeAskedFor();
                if (paths.length === 0) throw error;
                await files.fetch(paths);
            }
        }
    }

    private async startAnew(): Promise<LoadedFrom> {
        const listed = new Set((await this.files.list()).map(({path}) => path)), files = this._used = new FetchedFiles(this.files, listed);
        return {files, assets: new DataAssets(this.registry, {files, inflate: this.inflate}, TOLERATES_OTHER_SCHEMAS)};
    }
}
