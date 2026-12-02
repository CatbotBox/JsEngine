import type {DecodedImage} from "../../engine/assets/image/decodedImage";
import {emptyListSelection, PLAIN_CLICK, selectionModifiersOf} from "../../engine/ui/selection/listSelection";
import {PROJECT_ITEM_HOOK} from "../project/editorUiHooks";
import {DialogPrompts} from "./dialogs";
import {commandButton} from "./commandButtons";
import {showCommandMenu} from "./commandMenus";
import {createButton, createElement} from "./dom";
import type {EditorCommands} from "./editorCommands";
import type {EditorWorkspace} from "../model/editorWorkspace";
import {baseNameOf, PROJECT_ITEM_KIND_TITLES, ROOT_FOLDER_PATH} from "../model/projectFiles";
import type {ProjectFileKind, ProjectFolder, ProjectItemKind, ProjectItemRef} from "../model/projectFiles";
import {acceptsFolderDrop, assetDragPayload} from "../model/projectDrops";
import {projectKeyAction} from "../model/projectKeys";
import {PROJECT_ITEM_BADGES, projectCrumbs} from "../model/projectListing";
import {projectFolderMenu, projectItemMenu} from "../model/projectMenus";
import {ProjectPanel} from "../model/projectPanel";
import {PROJECT_SEARCH_PLACEHOLDER} from "../model/projectSearch";
import {hasThumbnail} from "../model/projectThumbnails";
import type {Thumbnail} from "../model/projectThumbnails";

export interface ProjectViewOptions {
    readonly rebuildsOnCodeChange: boolean;
}

const DRAG_TEXT_TYPE = "text/plain";
const DROP_TARGET_CLASS = "drop-target";
const SELECTED_CLASS = "selected";
const NEW_FOLDER_TEXT = "New Folder";
const NEW_SCENE_TEXT = "New Scene";
const IN_SHOWN_FOLDER_HINT = "in the folder shown here";
const REFRESH_HINT = "list the project's files again";
const EMPTY_FOLDER_TEXT = "This folder is empty. Drag an entity here to make a prefab.";
const NO_SEARCH_RESULTS_TEXT = "No files match the search.";
const SEARCH_RESULTS_TEXT = "Search results";
const NO_SEARCH = "";
const START_SCENE_CLASS = "start-scene";
const START_SCENE_TITLE = "the start scene";
const THUMBNAIL_CLASS = "project-thumbnail";
const NO_THUMBNAIL_CLASS = "no-thumbnail";
const ITEM_PATH_ATTRIBUTE = PROJECT_ITEM_HOOK;
const KEY_ESCAPE = "Escape";
const NEXT_KEYS: ReadonlySet<string> = new Set(["ArrowRight", "ArrowDown"]);
const PREVIOUS_KEYS: ReadonlySet<string> = new Set(["ArrowLeft", "ArrowUp"]);
const NO_INDEX = -1;
const FIRST_INDEX = 0;
const NEXT_STEP = 1;
const PREVIOUS_STEP = -1;

function canvasOf(document: Document, image: DecodedImage, className: string): HTMLCanvasElement {
    const canvas = createElement(document, "canvas", className);
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d");
    if (context !== null) {
        const pixels = context.createImageData(image.width, image.height);
        pixels.data.set(image.rgba);
        context.putImageData(pixels, 0, 0);
    }
    return canvas;
}

export class ProjectView {
    public readonly panel: ProjectPanel;
    private readonly tree: HTMLElement;
    private readonly grid: HTMLElement;
    private readonly breadcrumb: HTMLElement;
    private readonly search: HTMLInputElement;

    public constructor(container: HTMLElement, private readonly workspace: EditorWorkspace, private readonly commands: EditorCommands, options: ProjectViewOptions) {
        const document = container.ownerDocument;
        this.panel = new ProjectPanel(workspace, {prompts: new DialogPrompts(() => this.grid.ownerDocument), rebuildsOnCodeChange: options.rebuildsOnCodeChange});
        const toolbar = createElement(document, "div", "project-toolbar");
        this.breadcrumb = createElement(document, "div", "project-breadcrumb");
        this.search = createElement(document, "input", "field-input project-search");
        this.search.type = "search";
        this.search.placeholder = PROJECT_SEARCH_PLACEHOLDER;
        this.search.setAttribute("aria-label", "Search project files");
        this.search.addEventListener("input", () => this.panel.setSearch(this.search.value));
        this.search.addEventListener("keydown", event => {
            if (event.key !== KEY_ESCAPE || this.search.value.length === 0) return;
            event.preventDefault();
            event.stopPropagation();
            this.panel.setSearch(NO_SEARCH);
        });
        toolbar.append(
            this.breadcrumb,
            this.search,
            commandButton(document, commands.registry, commands.assets.createFolder, {className: "", text: NEW_FOLDER_TEXT, hint: IN_SHOWN_FOLDER_HINT}),
            commandButton(document, commands.registry, commands.assets.createScene, {className: "", text: NEW_SCENE_TEXT, hint: IN_SHOWN_FOLDER_HINT}),
            commandButton(document, commands.registry, commands.assets.refresh, {className: "", hint: REFRESH_HINT}),
        );
        const body = createElement(document, "div", "project-body");
        this.tree = createElement(document, "div", "project-tree");
        this.tree.setAttribute("role", "tree");
        this.grid = createElement(document, "div", "project-grid");
        this.grid.setAttribute("role", "listbox");
        this.grid.setAttribute("aria-multiselectable", "true");
        this.grid.tabIndex = 0;
        body.append(this.tree, this.grid);
        container.replaceChildren(toolbar, body);
        this.installFolderDrop(this.grid, () => this.panel.currentFolder);
        this.grid.addEventListener("click", event => {
            if (event.target !== this.grid || event.ctrlKey || event.metaKey || event.shiftKey) return;
            this.panel.select(emptyListSelection());
        });
        this.grid.addEventListener("contextmenu", event => {
            if (event.target !== this.grid) return;
            event.preventDefault();
            this.showFolderMenu(event, this.panel.currentFolder);
        });
        this.grid.addEventListener("keydown", event => this.onKeyDown(event));
        this.panel.on("listing", () => this.render());
        this.panel.on("selection", () => this.showSelection());
        this.panel.on("reveal", () => this.grid.querySelector(`.${SELECTED_CLASS}`)?.scrollIntoView({block: "nearest"}));
        this.rebind();
    }

    public rebind(): void {
        this.panel.bind();
    }

    private render(): void {
        if (this.search.value !== this.panel.search) this.search.value = this.panel.search;
        this.renderBreadcrumb();
        this.tree.replaceChildren(this.folderNode(this.panel.root, 0));
        this.renderGrid();
    }

    private renderBreadcrumb(): void {
        const document = this.breadcrumb.ownerDocument;
        if (this.panel.searching) {
            this.breadcrumb.replaceChildren(createElement(document, "span", "crumb", SEARCH_RESULTS_TEXT));
            return;
        }
        const crumbs: HTMLElement[] = [];
        for (const crumb of projectCrumbs(this.workspace.session.files.rootLabel, this.panel.currentFolder)) {
            if (crumbs.length > 0) crumbs.push(createElement(document, "span", "crumb-separator", "/"));
            crumbs.push(this.crumb(document, crumb.label, crumb.folder));
        }
        this.breadcrumb.replaceChildren(...crumbs);
    }

    private crumb(document: Document, text: string, folder: string): HTMLElement {
        const crumb = createButton(document, {className: "crumb", text, title: folder === ROOT_FOLDER_PATH ? "Project root" : folder, onClick: () => this.panel.openFolder(folder)});
        this.installFolderDrop(crumb, () => folder);
        return crumb;
    }

    private folderNode(folder: ProjectFolder, depth: number): HTMLElement {
        const document = this.tree.ownerDocument;
        const node = createElement(document, "div", "project-folder-node");
        const row = createElement(document, "div", "project-folder-row");
        row.setAttribute("role", "treeitem");
        row.classList.toggle(SELECTED_CLASS, folder.path === this.panel.currentFolder && !this.panel.searching);
        row.style.paddingLeft = `${depth}em`;
        const open = this.panel.isExpanded(folder.path);
        const arrow = createElement(document, "span", folder.folders.length === 0 ? "tree-arrow leaf" : open ? "tree-arrow expanded" : "tree-arrow");
        arrow.addEventListener("click", event => {
            event.stopPropagation();
            this.panel.setExpanded(folder.path, !open);
        });
        const label = folder.path === ROOT_FOLDER_PATH ? this.workspace.session.files.rootLabel : folder.name;
        row.append(arrow, createElement(document, "span", "file-icon kind-folder", PROJECT_ITEM_BADGES.folder), createElement(document, "span", "project-folder-name", label));
        row.addEventListener("click", () => this.panel.openFolder(folder.path));
        row.addEventListener("contextmenu", event => {
            event.preventDefault();
            this.showFolderMenu(event, folder.path);
        });
        this.installFolderDrop(row, () => folder.path);
        node.append(row);
        if (open) for (const child of folder.folders) node.append(this.folderNode(child, depth + 1));
        return node;
    }

    private renderGrid(): void {
        const document = this.grid.ownerDocument;
        const elements = this.panel.shownItems().map(item => this.gridItem(document, item));
        if (elements.length === 0) elements.push(createElement(document, "p", "project-empty", this.panel.searching ? NO_SEARCH_RESULTS_TEXT : EMPTY_FOLDER_TEXT));
        this.grid.replaceChildren(...elements);
    }

    private gridItem(document: Document, item: ProjectItemRef): HTMLElement {
        const {path, kind} = item;
        const element = createElement(document, "div", `project-item kind-${kind}`);
        element.setAttribute("role", "option");
        element.setAttribute(ITEM_PATH_ATTRIBUTE, path);
        element.tabIndex = -1;
        const start = path === this.panel.startScene;
        element.title = start ? `${PROJECT_ITEM_KIND_TITLES[kind]}: ${path} (${START_SCENE_TITLE})` : `${PROJECT_ITEM_KIND_TITLES[kind]}: ${path}`;
        const selected = this.panel.selectedPaths.includes(path);
        element.classList.toggle(SELECTED_CLASS, selected);
        element.setAttribute("aria-selected", String(selected));
        element.classList.toggle(START_SCENE_CLASS, start);
        element.append(this.itemIcon(document, item), createElement(document, "span", "project-item-name", baseNameOf(path)));
        element.addEventListener("click", event => {
            event.stopPropagation();
            this.panel.clickItem(path, selectionModifiersOf(event));
        });
        element.addEventListener("dblclick", () => this.panel.activate(path, kind));
        element.addEventListener("contextmenu", event => {
            event.preventDefault();
            event.stopPropagation();
            if (!this.panel.selectedPaths.includes(path)) this.panel.clickItem(path, PLAIN_CLICK);
            this.showItemMenu(event, path, kind);
        });
        if (kind === "folder") this.installFolderDrop(element, () => path);
        else this.installFileDrag(element, path, kind);
        return element;
    }

    private itemIcon(document: Document, item: ProjectItemRef): HTMLElement {
        const icon = createElement(document, "span", `file-icon kind-${item.kind}`, PROJECT_ITEM_BADGES[item.kind]);
        if (item.kind === "folder" || !hasThumbnail(item.path)) return icon;
        const entry = this.panel.fileEntry(item.path);
        if (entry === undefined) return icon;
        const ready = this.panel.thumbnails.peek(entry);
        if (ready !== undefined) return this.thumbnailElement(document, ready, icon);
        void this.panel.thumbnails.request(entry).then(thumbnail => {
            if (icon.isConnected) icon.replaceWith(this.thumbnailElement(document, thumbnail, icon));
        });
        return icon;
    }

    private thumbnailElement(document: Document, thumbnail: Thumbnail, icon: HTMLElement): HTMLElement {
        if (thumbnail.kind === "icon") {
            icon.classList.add(NO_THUMBNAIL_CLASS);
            icon.title = thumbnail.reason;
            return icon;
        }
        return canvasOf(document, thumbnail.image, THUMBNAIL_CLASS);
    }

    private showSelection(): void {
        const selected = this.panel.selectedPaths;
        for (const element of this.grid.querySelectorAll<HTMLElement>(`[${ITEM_PATH_ATTRIBUTE}]`)) {
            const isSelected = selected.includes(element.getAttribute(ITEM_PATH_ATTRIBUTE) ?? "");
            element.classList.toggle(SELECTED_CLASS, isSelected);
            element.setAttribute("aria-selected", String(isSelected));
        }
        this.commands.registry.changed();
    }

    private onKeyDown(event: KeyboardEvent): void {
        const panel = this.panel;
        const action = projectKeyAction(event.key, event.ctrlKey || event.metaKey);
        const selected = panel.selectedPaths;
        const primary = panel.primaryPath;
        let handled = true;
        if (action === "remove") this.commands.assets.remove.runWith(selected);
        else if (action === "rename" && primary !== undefined) this.commands.assets.rename.runWith(primary);
        else if (action === "activate" && primary !== undefined) panel.activate(primary, panel.kindOf(primary));
        else if (action === "duplicate") this.commands.assets.duplicate.runWith(selected);
        else if (action === "selectAll") panel.selectAll();
        else if (NEXT_KEYS.has(event.key) || PREVIOUS_KEYS.has(event.key)) this.step(NEXT_KEYS.has(event.key) ? NEXT_STEP : PREVIOUS_STEP, event.shiftKey);
        else handled = false;
        if (!handled) return;
        event.preventDefault();
        event.stopPropagation();
    }

    private step(direction: number, extend: boolean): void {
        const paths = this.panel.shownItems().map(item => item.path);
        if (paths.length === 0) return;
        const primary = this.panel.primaryPath;
        const index = primary === undefined ? NO_INDEX : paths.indexOf(primary);
        const next = index === NO_INDEX ? FIRST_INDEX : Math.min(paths.length - 1, Math.max(FIRST_INDEX, index + direction));
        this.panel.clickItem(paths[next], {toggle: false, extend});
        this.itemElement(paths[next])?.focus();
    }

    private itemElement(path: string): HTMLElement | undefined {
        return [...this.grid.querySelectorAll<HTMLElement>(`[${ITEM_PATH_ATTRIBUTE}]`)].find(element => element.getAttribute(ITEM_PATH_ATTRIBUTE) === path);
    }

    private installFileDrag(element: HTMLElement, path: string, kind: ProjectFileKind): void {
        element.draggable = true;
        element.addEventListener("dragstart", event => {
            this.workspace.drag = assetDragPayload(this.panel.selectedPaths, path, kind);
            if (event.dataTransfer === null) return;
            event.dataTransfer.effectAllowed = "copyMove";
            event.dataTransfer.setData(DRAG_TEXT_TYPE, path);
        });
        element.addEventListener("dragend", () => this.workspace.drag = undefined);
    }

    private installFolderDrop(element: HTMLElement, folderOf: () => string): void {
        const accepts = (): boolean => {
            const drag = this.workspace.drag;
            return drag !== undefined && acceptsFolderDrop(drag, folderOf());
        };
        element.addEventListener("dragover", event => {
            if (!accepts()) return;
            event.preventDefault();
            event.stopPropagation();
            if (event.dataTransfer !== null) event.dataTransfer.dropEffect = this.workspace.drag?.kind === "entities" ? "copy" : "move";
            element.classList.add(DROP_TARGET_CLASS);
        });
        element.addEventListener("dragleave", () => element.classList.remove(DROP_TARGET_CLASS));
        element.addEventListener("drop", event => {
            element.classList.remove(DROP_TARGET_CLASS);
            const drag = this.workspace.drag;
            if (drag === undefined || !accepts()) return;
            event.preventDefault();
            event.stopPropagation();
            this.workspace.drag = undefined;
            void this.panel.dropOnFolder(drag, folderOf());
        });
    }

    private showFolderMenu(event: MouseEvent, folder: string): void {
        showCommandMenu(this.grid.ownerDocument, event.clientX, event.clientY, projectFolderMenu(this.commands, folder, folder === ROOT_FOLDER_PATH, this.panel.selectedPaths));
    }

    private showItemMenu(event: MouseEvent, path: string, kind: ProjectItemKind): void {
        if (kind === "folder") {
            this.showFolderMenu(event, path);
            return;
        }
        showCommandMenu(this.grid.ownerDocument, event.clientX, event.clientY, projectItemMenu(this.commands, {path, kind}, this.panel.selectedPaths));
    }
}
