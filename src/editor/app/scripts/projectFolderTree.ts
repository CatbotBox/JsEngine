import type {Entity} from "@jsengine/engine/core";
import type {UiTreeKey, UiTreeRowBadge, UiTreeSource} from "@jsengine/engine/ui";
import {findFolder, ROOT_FOLDER_PATH} from "../../model/projectFiles";
import type {ProjectFolder} from "../../model/projectFiles";

const NO_KEYS: readonly UiTreeKey[] = [];
const ROOT_KEYS: readonly UiTreeKey[] = [ROOT_FOLDER_PATH];
const NO_VIEWS: ReadonlySet<Entity> = new Set();
const NO_ROOT_LABEL = "";

export class ProjectFolderTree implements UiTreeSource {
    public views: ReadonlySet<Entity> = NO_VIEWS;
    private _root: ProjectFolder | undefined;
    private _rootLabel = NO_ROOT_LABEL;
    private _version = 0;
    private _badgeOrNone: UiTreeRowBadge | undefined;

    public sourcesTreeOf(view: Entity): boolean {
        return this.views.has(view);
    }

    public versionOf(): number {
        return this._version;
    }

    public rootsOf(): readonly UiTreeKey[] {
        return this._root === undefined ? NO_KEYS : ROOT_KEYS;
    }

    public childrenOf(_view: Entity, key: UiTreeKey): readonly UiTreeKey[] {
        const folder = this.folderOf(key);
        return folder === undefined ? NO_KEYS : folder.folders.map(child => child.path);
    }

    public labelOf(_view: Entity, key: UiTreeKey): string {
        if (key === ROOT_FOLDER_PATH) return this._rootLabel;
        return this.folderOf(key)?.name ?? String(key);
    }

    public badgeOf(): UiTreeRowBadge | undefined {
        return this._badgeOrNone;
    }

    public showBadges(badgeOrNone: UiTreeRowBadge | undefined): void {
        if (badgeOrNone === this._badgeOrNone) return;
        this._badgeOrNone = badgeOrNone;
        this._version++;
    }

    public show(root: ProjectFolder | undefined, rootLabel: string): void {
        if (root === this._root && rootLabel === this._rootLabel) return;
        this._root = root;
        this._rootLabel = rootLabel;
        this._version++;
    }

    private folderOf(key: UiTreeKey): ProjectFolder | undefined {
        return this._root === undefined || typeof key !== "string" ? undefined : findFolder(this._root, key);
    }
}
