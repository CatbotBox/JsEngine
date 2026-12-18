import {System} from "@jsengine/engine/core";
import type {Entity, EntityManager, SystemCtor} from "@jsengine/engine/core";
import type {DecodedImage} from "@jsengine/engine/assets";
import {RenderingSystemGroup, TextColor} from "@jsengine/engine/rendering";
import {parentEntityOf} from "@jsengine/engine/scene";
import {NO_ROW_INDEX, UiBox, UiImage, UiListLookSystem, UiListRow, UiSize, UiText, UiTreeRowSystem} from "@jsengine/engine/ui";
import {baseNameOf} from "../../model/projectFiles";
import type {ProjectItemRef} from "../../model/projectFiles";
import type {FileTypeIcons} from "../../model/fileTypeIcons";
import type {ProjectPanel} from "../../model/projectPanel";
import {hasThumbnail} from "../../model/projectThumbnails";
import type {Thumbnail} from "../../model/projectThumbnails";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppProjectItemPart, EditorAppProjectItems, PROJECT_ITEM_PARTS} from "./projectComponents";
import {badgeBackgroundOf, badgeForegroundOf, filePictureOf, projectImagesOf, showPictureIn, thumbnailBoxOf, thumbnailSpriteOf} from "./projectItemLook";
import type {PictureBox, ProjectImageOf} from "./projectItemLook";
import {EditorAppProjectPanel} from "./projectPanelResource";

const INCLUDE_DISABLED = true;
const NEVER_FILLED = -1;
const NO_TEXT = "";
const ROW_SEARCH_DEPTH = 3;
const PART_COMPONENTS = {read: {part: EditorAppProjectItemPart}};
const EVERY_PART = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const ROW_COMPONENTS = {read: {row: UiListRow}};

interface FoundPart {
    readonly entity: Entity;
    readonly part: string;
}

function showText(text: UiText | undefined, shown: string, foreground: TextColor = TextColor.DEFAULT): void {
    if (text === undefined) return;
    if (text.text !== shown) text.text = shown;
    if (text.foreground !== foreground) text.foreground = foreground;
}

function showEnabled(entityManager: EntityManager, entity: Entity, enabled: boolean): void {
    if (entityManager.isEnabled(entity) !== enabled) entityManager.setEnabledState(entity, enabled);
}

function showPicture(image: UiImage | undefined, size: UiSize | undefined, picture: DecodedImage | undefined): void {
    if (image === undefined || size === undefined) return;
    const sprite = picture === undefined ? undefined : thumbnailSpriteOf(picture);
    if (image.image !== sprite) image.image = sprite;
    if (picture === undefined) return;
    const box = thumbnailBoxOf(picture);
    if (size.width !== box.width) size.width = box.width;
    if (size.height !== box.height) size.height = box.height;
}

interface ShownItem {
    readonly item: ProjectItemRef | undefined;
    readonly thumbnail: Thumbnail | undefined;
}

interface FilledVersions {
    readonly listing: number;
    readonly thumbnails: number;
    readonly parts: number;
    readonly icons: number;
    readonly pictureOrNone: PictureBox | undefined;
}

function sameFilled(a: FilledVersions, b: FilledVersions): boolean {
    return a.listing === b.listing && a.thumbnails === b.thumbnails && a.parts === b.parts && a.icons === b.icons && a.pictureOrNone === b.pictureOrNone;
}

interface ItemIcons {
    readonly icons: FileTypeIcons;
    readonly pictureOrNone: PictureBox | undefined;
    readonly projectImageOf: ProjectImageOf;
}

export class EditorAppProjectCellSystem extends System {
    private readonly _parts = this.createEntityQuery([EditorAppProjectItemPart]);
    private readonly _rows = this.createEntityQuery([UiListRow]);
    private readonly _movedRows = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0};
    private readonly _found: FoundPart[] = [];
    private _filled: FilledVersions = {listing: NEVER_FILLED, thumbnails: NEVER_FILLED, parts: NEVER_FILLED, icons: NEVER_FILLED, pictureOrNone: undefined};

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTreeRowSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiListLookSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._parts);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const project = resources.getOrCreate(EditorAppProject), panel = project.projectPanel;
        const shown = resources.getOrCreate(EditorAppProjectPanel);
        if (panel === undefined) return;
        this._movedRows.filterLastUpdated = this.lastUpdateStamp;
        const icons = project.fileIcons;
        const pictureOrNone = editorAppLookOf(this.world).projectItem.pictureOrNone;
        const filled = {listing: panel.listingVersion, thumbnails: shown.thumbnailsArrived, parts: this._parts.entityCountIncludingDisabled(), icons: icons.version, pictureOrNone};
        const rowsMoved = this._rows.stream(ROW_COMPONENTS, this._movedRows).hasAny();
        if (!rowsMoved && sameFilled(filled, this._filled)) return;
        this._filled = filled;
        this.fill(panel, shown, {icons, pictureOrNone, projectImageOf: projectImagesOf(panel, () => shown.thumbnailsArrived++)});
    }

    private fill(panel: ProjectPanel, shown: EditorAppProjectPanel, icons: ItemIcons): void {
        const items = panel.shownItems();
        const parts = this._found;
        parts.length = 0;
        this._parts.stream(PART_COMPONENTS, EVERY_PART).forEach(({entity, part}) => parts.push({entity, part: part.part}));
        for (const {entity, part} of parts) {
            const index = this.itemIndexOf(entity);
            if (index !== undefined) this.fillPart(entity, part, this.shownItem(panel, shown, items[index]), icons);
        }
    }

    private fillPart(entity: Entity, part: string, shown: ShownItem, itemIcons: ItemIcons): void {
        const entityManager = this.entityManager;
        const {item, thumbnail} = shown;
        const {icons, pictureOrNone} = itemIcons;
        const icon = item === undefined ? undefined : icons.iconOfItem(item);
        const picture = thumbnail?.kind === "image" ? thumbnail.image : undefined;
        if (part === PROJECT_ITEM_PARTS.name) showText(entityManager.getComponent<UiText>(entity, UiText), item === undefined ? NO_TEXT : baseNameOf(item.path));
        else if (part === PROJECT_ITEM_PARTS.badgeText) {
            showText(entityManager.getComponent<UiText>(entity, UiText), item === undefined ? NO_TEXT : icons.textOfItem(item), icon === undefined ? TextColor.DEFAULT : badgeForegroundOf(icon));
            showEnabled(entityManager, entity, pictureOrNone === undefined);
        } else if (part === PROJECT_ITEM_PARTS.badgeImage) {
            const iconPicture = icon === undefined || pictureOrNone === undefined ? undefined : filePictureOf(icon, pictureOrNone, itemIcons.projectImageOf);
            showPictureIn(entityManager.getComponent<UiImage>(entity, UiImage), entityManager.getComponent<UiSize>(entity, UiSize), iconPicture);
            showEnabled(entityManager, entity, iconPicture !== undefined);
        } else if (part === PROJECT_ITEM_PARTS.badge) {
            const box = entityManager.getComponent<UiBox>(entity, UiBox);
            const background = icon === undefined ? undefined : pictureOrNone === undefined ? badgeBackgroundOf(icon) : TextColor.DEFAULT;
            if (box !== undefined && background !== undefined && box.background !== background) box.background = background;
            this.shapeBadge(entity, box);
            showEnabled(entityManager, entity, picture === undefined);
        } else if (part === PROJECT_ITEM_PARTS.thumbnail) showEnabled(entityManager, entity, picture !== undefined);
        else if (part === PROJECT_ITEM_PARTS.thumbnailImage) showPicture(entityManager.getComponent<UiImage>(entity, UiImage), entityManager.getComponent<UiSize>(entity, UiSize), picture);
    }

    private shapeBadge(badge: Entity, box: UiBox | undefined): void {
        const entityManager = this.entityManager, look = editorAppLookOf(this.world).projectItem;
        const size = entityManager.getComponent<UiSize>(badge, UiSize), item = parentEntityOf(this.world, badge);
        const itemBox = item === undefined ? undefined : entityManager.getComponent<UiBox>(item, UiBox);
        if (size !== undefined && size.width !== look.badgeWidth) size.width = look.badgeWidth;
        if (size !== undefined && size.height !== look.badgeHeight) size.height = look.badgeHeight;
        if (box !== undefined && box.cornerRadius !== look.badgeCornerRadius) box.cornerRadius = look.badgeCornerRadius;
        if (itemBox !== undefined && itemBox.cornerRadius !== look.itemCornerRadius) itemBox.cornerRadius = look.itemCornerRadius;
    }

    private shownItem(panel: ProjectPanel, shown: EditorAppProjectPanel, item: ProjectItemRef | undefined): ShownItem {
        if (item === undefined || item.kind === "folder" || !hasThumbnail(item.path)) return {item, thumbnail: undefined};
        const entry = panel.fileEntry(item.path);
        if (entry === undefined) return {item, thumbnail: undefined};
        const thumbnail = panel.thumbnails.peek(entry);
        if (thumbnail === undefined) void panel.thumbnails.request(entry).then(() => shown.thumbnailsArrived++);
        return {item, thumbnail};
    }

    private itemIndexOf(part: Entity): number | undefined {
        const entityManager = this.entityManager;
        let node: Entity | undefined = part;
        for (let depth = 0; depth < ROW_SEARCH_DEPTH && node !== undefined; depth++) {
            node = parentEntityOf(this.world, node);
            const row = node === undefined ? undefined : entityManager.getComponent<UiListRow>(node, UiListRow);
            if (row === undefined) continue;
            const ownsRow = entityManager.exists(row.list) && entityManager.hasComponent(row.list, EditorAppProjectItems);
            return ownsRow && row.index !== NO_ROW_INDEX ? row.index : undefined;
        }
        return undefined;
    }
}
