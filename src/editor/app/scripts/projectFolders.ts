import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {revealTreeNode, scrollToListRow, selectListRows, setTreeNodeExpanded, UiEvents, UiListSelection, UiTreeSources, UiTreeViewState} from "@jsengine/engine/ui";
import type {UiTreeRowBadge} from "@jsengine/engine/ui";
import {FOLDER_FILE_TYPE} from "../../model/fileTypeIcons";
import type {FileTypeIcons} from "../../model/fileTypeIcons";
import type {ProjectPanel} from "../../model/projectPanel";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppProjectFolders} from "./projectComponents";
import {filePictureOf, projectImagesOf, treeBadgeOf} from "./projectItemLook";
import type {PictureBox} from "./projectItemLook";
import {EditorAppProjectPanelSystem} from "./projectPanelHost";
import {EditorAppProjectPanel} from "./projectPanelResource";

const TREE_COMPONENTS = {read: {state: UiTreeViewState, selection: UiListSelection}};
const WITH_ENTITY = {includeEntity: true as const};
const NO_ROWS: readonly number[] = [];
const EXPANDED = true;
const NEVER_SHOWN = -1;

interface ShownFolderBadge {
    readonly iconsVersion: number;
    readonly thumbnailsArrived: number;
    readonly pictureOrNone: PictureBox | undefined;
    readonly badgeOrNone: UiTreeRowBadge | undefined;
}

function shownFolderOf(panel: ProjectPanel): string | undefined {
    return panel.searching ? undefined : panel.currentFolder;
}

export class EditorAppProjectFolderSystem extends System {
    private readonly _trees = this.createEntityQuery([EditorAppProjectFolders, UiTreeViewState, UiListSelection]);
    private _shown!: EditorAppProjectPanel;
    private _badge: ShownFolderBadge = {iconsVersion: NEVER_SHOWN, thumbnailsArrived: NEVER_SHOWN, pictureOrNone: undefined, badgeOrNone: undefined};

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppProjectPanelSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._trees);
        this._shown = this.world.resources.getOrCreate(EditorAppProjectPanel);
        this.world.resources.getOrCreate(UiTreeSources).add(this._shown.folders);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiTreeSources)?.remove(this._shown.folders);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const views: Entity[] = [];
        this._trees.stream(TREE_COMPONENTS, WITH_ENTITY).forEach(({entity}) => views.push(entity));
        const folders = this._shown.folders;
        if (views.length !== folders.views.size || views.some(view => !folders.views.has(view))) folders.views = new Set(views);
        const project = resources.getOrCreate(EditorAppProject);
        const panel = project.projectPanel;
        folders.showBadges(this.folderBadgeOrNone(project.fileIcons, panel, editorAppLookOf(this.world).folderPictureOrNone));
        if (panel === undefined) return;
        const events = resources.tryGet(UiEvents);
        this._trees.stream(TREE_COMPONENTS, WITH_ENTITY).consume(({entity, state, selection}) => {
            if (events !== undefined && events.of("change").some(change => change.target === entity)) this.openSelected(panel, state, selection);
            this.showFolder(entity, panel, state);
        });
    }

    private folderBadgeOrNone(icons: FileTypeIcons, panelOrNone: ProjectPanel | undefined, pictureOrNone: PictureBox | undefined): UiTreeRowBadge | undefined {
        const iconsVersion = icons.version, thumbnailsArrived = this._shown.thumbnailsArrived, shown = this._badge;
        if (shown.iconsVersion === iconsVersion && shown.thumbnailsArrived === thumbnailsArrived && shown.pictureOrNone === pictureOrNone) return shown.badgeOrNone;
        const projectImageOf = projectImagesOf(panelOrNone, () => this._shown.thumbnailsArrived++);
        const picture = pictureOrNone === undefined ? undefined : filePictureOf(icons.iconOf(FOLDER_FILE_TYPE), pictureOrNone, projectImageOf);
        const badgeOrNone = picture === undefined ? undefined : treeBadgeOf(picture);
        this._badge = {iconsVersion, thumbnailsArrived, pictureOrNone, badgeOrNone};
        return badgeOrNone;
    }

    private openSelected(panel: ProjectPanel, state: Readonly<UiTreeViewState>, selection: Readonly<UiListSelection>): void {
        const key = state.rows[selection.cursor]?.key;
        if (typeof key !== "string" || !selection.isSelected(selection.cursor) || key === shownFolderOf(panel)) return;
        panel.openFolder(key);
    }

    private showFolder(tree: Entity, panel: ProjectPanel, state: Readonly<UiTreeViewState>): void {
        const wanted = shownFolderOf(panel);
        if (wanted === this._shown.shownFolder) return;
        if (wanted === undefined) {
            selectListRows(this.world, tree, NO_ROWS);
            this._shown.shownFolder = wanted;
            return;
        }
        const row = state.rowOfKey.get(wanted);
        if (row === undefined) {
            revealTreeNode(this.world, tree, wanted);
            return;
        }
        setTreeNodeExpanded(this.world, tree, wanted, EXPANDED);
        selectListRows(this.world, tree, [row]);
        scrollToListRow(this.world, tree, row);
        this._shown.shownFolder = wanted;
    }
}
