import type {Entity} from "@jsengine/engine/core";
import {GallerySystem} from "./gallerySystem";
import {PointerButton} from "@jsengine/engine/input";
import {
    beginTreeRename,
    draggedTreeKeys,
    dragSessionOf,
    listContextRowOf,
    movedTreeKeys,
    NO_ROW_INDEX,
    openUiContextMenu,
    revealTreeNode,
    selectListRow,
    treeDropTargetOf,
    treeRowAt,
    UiEvents,
    UiList,
    UiListContextRow,
    UiListSelection,
    UiText,
    UiTreeSources,
    UiTreeViewState,
} from "@jsengine/engine/ui";
import type {DropTarget, UiChooseEvent, UiContextMenuEvent, UiDropEvent, UiDropZone, UiMoveEvent, UiSubmitEvent, UiTreeKey} from "@jsengine/engine/ui";
import {GalleryTreeEdits, GalleryTreeView} from "./components";
import {ADD_CHILD_NODE_ID, ADD_ROOT_NODE_ID, ADD_SIBLING_NODE_ID, DELETE_NODE_ID, galleryNodeMenu, RENAME_NODE_ID} from "./galleryNodeMenu";
import {GALLERY_TREE_NODES, GalleryTree, isGalleryKey, ROOT_PARENT} from "./galleryTreeSource";
import type {SavedTreeEdits} from "./galleryTreeSource";

export const GALLERY_NODE_KIND = "galleryNode";

const NO_OTHER_NODES = "";
const SINGLE_NODE = 1;
const STATUS_SEPARATOR = "  |  ";
const NO_NODE_TEXT = "none";
const TREE_END_TEXT = "the end";
const RENAME_ARROW = " -> ";
const STATUS_COMPONENTS = {read: {gallery: GalleryTreeView, list: UiList, selection: UiListSelection}};
const EVERY_VIEW = {includeEntity: true as const};
const EDITS_COMPONENTS = {read: {edits: GalleryTreeEdits}};
const SAVED_EDITS_COMPONENTS = {write: {edits: GalleryTreeEdits}};

function isGallerySibling(key: UiTreeKey | null): key is number | null {
    return key === null || isGalleryKey(key);
}

function galleryTargetOf(target: DropTarget<UiTreeKey>): DropTarget<number> | undefined {
    const {parent, before} = target;
    return isGallerySibling(parent) && isGallerySibling(before) ? {parent, before} : undefined;
}

function hasEdits(edits: SavedTreeEdits): boolean {
    return edits.siblings.length > 0 || edits.labels.length > 0;
}

export class GalleryTreeSystem extends GallerySystem {
    private readonly _views = this.createEntityQuery([GalleryTreeView, UiList, UiListSelection]);
    private readonly _changedViews = {includeEntity: true as const, filterLastUpdated: 0, structuralFilter: "additions" as const};
    private readonly _contextRow = new UiListContextRow();
    private readonly _editViews = this.createEntityQuery([GalleryTreeView, GalleryTreeEdits]);
    private readonly _addedEdits = {filterLastUpdated: 0, structuralFilter: "additions" as const};
    private readonly _adoptedEdits = new WeakSet<SavedTreeEdits>();
    private readonly _loadedEdits: SavedTreeEdits[] = [];
    private _tree!: GalleryTree;
    private _lastMove = NO_NODE_TEXT;
    private _lastRename = NO_NODE_TEXT;
    private _menuNode: number | undefined;

    protected onCreate(): void {
        this.requireAnyForUpdate(this._views);
        this._tree = new GalleryTree(this.world);
        this.world.resources.getOrCreate(UiTreeSources).add(this._tree);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiTreeSources)?.remove(this._tree);
    }

    onUpdate(): void {
        this.adoptLoadedEdits();
        const events = this.world.resources.getOrCreate(UiEvents);
        const drops = events.of("drop");
        let changed = false;
        for (let i = 0; i < drops.length; i++) {
            if (this.applyDrop(drops[i])) changed = true;
        }
        const moves = events.of("move");
        for (let i = 0; i < moves.length; i++) {
            if (this.applyKeyMove(moves[i])) changed = true;
        }
        const submits = events.of("submit");
        for (let i = 0; i < submits.length; i++) {
            if (this.applyRename(submits[i])) changed = true;
        }
        const chosen = events.of("choose");
        for (let i = 0; i < chosen.length; i++) {
            if (this.applyMenuChoice(chosen[i])) changed = true;
        }
        const menuRequests = events.of("contextMenu");
        for (let i = 0; i < menuRequests.length; i++) this.openNodeMenu(menuRequests[i]);
        if (changed) this.saveEdits();
        this._changedViews.filterLastUpdated = this.lastUpdateStamp;
        this._views.stream(STATUS_COMPONENTS, changed ? EVERY_VIEW : this._changedViews).consume(({entity, gallery, list, selection}) => {
            const status = this.entityManager.getComponent<UiText>(gallery.status, UiText);
            if (status === undefined) return;
            const line = this.statusLine(entity, list.rowCount, selection);
            if (status.text !== line) status.text = line;
        });
    }

    private adoptLoadedEdits(): void {
        const loaded = this._loadedEdits, adopted = this._adoptedEdits;
        loaded.length = 0;
        this._addedEdits.filterLastUpdated = this.lastUpdateStamp;
        this._editViews.stream(EDITS_COMPONENTS, this._addedEdits).consume(({edits}) => {
            if (adopted.has(edits)) return;
            adopted.add(edits);
            if (hasEdits(edits)) loaded.push(edits);
        });
        if (loaded.length > 0) this.rebuildTree(loaded[0]);
    }

    private rebuildTree(edits: SavedTreeEdits): void {
        const sources = this.world.resources.getOrCreate(UiTreeSources);
        sources.remove(this._tree);
        this._tree = new GalleryTree(this.world);
        this._tree.replayEdits(edits);
        sources.add(this._tree);
    }

    private saveEdits(): void {
        this._editViews.stream(SAVED_EDITS_COMPONENTS, EVERY_VIEW).consume(({edits}) => this._tree.writeEdits(edits));
    }

    private openNodeMenu(request: UiContextMenuEvent): void {
        const view = request.target;
        if (!this._tree.sourcesTreeOf(view)) return;
        const found = listContextRowOf(this.world, request, this._contextRow);
        const row = treeRowAt(this.world, view, found.index);
        const node = row !== undefined && isGalleryKey(row.key) ? row.key : undefined;
        const pointed = this.world.resources.getOrCreate(UiEvents).clicked(view, PointerButton.Right);
        const selection = this.entityManager.getComponent<UiListSelection>(view, UiListSelection);
        if (node !== undefined && pointed && selection?.isSelected(found.index) === false) selectListRow(this.world, view, found.index);
        this._menuNode = node;
        openUiContextMenu(this.world, view, galleryNodeMenu(node !== undefined), found.x, found.y);
    }

    private applyMenuChoice(choice: UiChooseEvent): boolean {
        const view = choice.target, node = this._menuNode;
        if (!this._tree.sourcesTreeOf(view)) return false;
        if (choice.id === ADD_ROOT_NODE_ID) return this.reveal(view, this._tree.add(ROOT_PARENT));
        if (node === undefined) return false;
        switch (choice.id) {
            case RENAME_NODE_ID:
                beginTreeRename(this.world, view, node);
                return false;
            case DELETE_NODE_ID:
                this._tree.remove(node);
                return true;
            case ADD_CHILD_NODE_ID:
                return this.reveal(view, this._tree.add(node));
            case ADD_SIBLING_NODE_ID:
                return this.reveal(view, this._tree.add(this._tree.parents[node]));
            default:
                return false;
        }
    }

    private reveal(view: Entity, node: number): boolean {
        revealTreeNode(this.world, view, node);
        return true;
    }

    private applyDrop(drop: UiDropEvent): boolean {
        const view = drop.target;
        const session = dragSessionOf(this.world);
        if (session.source !== view || session.kind !== GALLERY_NODE_KIND) return false;
        return this.moveNodes(view, draggedTreeKeys(this.world, view), drop.index, drop.zone);
    }

    private applyKeyMove(move: UiMoveEvent): boolean {
        return this.moveNodes(move.target, movedTreeKeys(this.world, move.target), move.index, move.zone);
    }

    private moveNodes(view: Entity, keys: readonly UiTreeKey[], index: number, zone: UiDropZone): boolean {
        if (!this._tree.sourcesTreeOf(view)) return false;
        const found = treeDropTargetOf(this.world, view, index, zone);
        const target = found === undefined ? undefined : galleryTargetOf(found);
        const nodes = keys.filter(isGalleryKey);
        if (target === undefined || nodes.length === 0) return false;
        const rowText = this.rowText(view, index);
        const moved = this._tree.move(nodes, target);
        if (moved.length === 0) return false;
        revealTreeNode(this.world, view, moved[0]);
        const others = moved.length > SINGLE_NODE ? ` +${moved.length - SINGLE_NODE}` : NO_OTHER_NODES;
        this._lastMove = `${this._tree.labels[moved[0]]}${others} ${zone} ${rowText}`;
        return true;
    }

    private applyRename(submit: UiSubmitEvent): boolean {
        const view = submit.target;
        if (!this._tree.sourcesTreeOf(view)) return false;
        const state = this.entityManager.getComponent<UiTreeViewState>(view, UiTreeViewState);
        const key = state?.renamedKey;
        if (state === undefined || key === undefined || !isGalleryKey(key)) return false;
        const previous = this._tree.labels[key];
        if (!this._tree.rename(key, state.renameText)) return false;
        revealTreeNode(this.world, view, key);
        this._lastRename = `${previous}${RENAME_ARROW}${state.renameText}`;
        return true;
    }

    private rowText(view: Entity, index: number): string {
        if (index === NO_ROW_INDEX) return TREE_END_TEXT;
        const row = treeRowAt(this.world, view, index);
        return row === undefined ? NO_NODE_TEXT : this._tree.labelOf(view, row.key);
    }

    private statusLine(view: Entity, rowCount: number, selection: Readonly<Pick<UiListSelection, "selected" | "cursor">>): string {
        const cursor = treeRowAt(this.world, view, selection.cursor);
        const cursorText = cursor === undefined ? NO_NODE_TEXT : this._tree.labelOf(view, cursor.key);
        return [`${rowCount} of ${GALLERY_TREE_NODES} nodes shown`, `${selection.selected.length} selected`, `cursor ${cursorText}`, `last move ${this._lastMove}`, `last rename ${this._lastRename}`].join(STATUS_SEPARATOR);
    }
}
