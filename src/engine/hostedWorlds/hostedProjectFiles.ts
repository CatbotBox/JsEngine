import {joinPath} from "../platform/paths";
import type {ProjectAssetFile, ProjectAssetFiles, ProjectLoadProgressListener} from "../project/assetFiles";
import type {ScenePreload} from "../scene/sceneManager";

const FOLDER_SEPARATOR = "/";

export class HostedProjectFiles implements ProjectAssetFiles {
    private readonly _listed: readonly ProjectAssetFile[];

    public constructor(private readonly parentFiles: ProjectAssetFiles, private readonly folder: string) {
        const prefix = folder + FOLDER_SEPARATOR;
        this._listed = parentFiles.list().filter(file => file.path.startsWith(prefix)).map(({path, size}) => ({path: path.slice(prefix.length), size}));
    }

    public list(): readonly ProjectAssetFile[] {
        return this._listed;
    }

    public ensureLoaded(paths: readonly string[], onProgress?: ProjectLoadProgressListener): Promise<void> {
        return this.parentFiles.ensureLoaded(paths.map(path => joinPath(this.folder, path)), onProgress);
    }

    public loadFetchingAsNeeded<T>(load: () => T, onProgress?: ProjectLoadProgressListener): Promise<T> {
        return this.parentFiles.loadFetchingAsNeeded(load, onProgress);
    }

    public loadStartFiles(): Promise<void> {
        return this.parentFiles.ensureLoaded(this.parentFiles.list().filter(file => file.startOf === this.folder).map(file => file.path));
    }
}

export function preloadIn(folder: string, preload: ScenePreload): ScenePreload {
    return paths => preload(paths.map(path => joinPath(folder, path)));
}
