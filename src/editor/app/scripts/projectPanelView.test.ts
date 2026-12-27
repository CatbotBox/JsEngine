import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {encodePpm} from "@jsengine/engine/assets";
import {EntityQuery} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import type {Modifiers} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import {Color, insertRenderBackendMarker, TextColor} from "@jsengine/engine/rendering";
import {parentEntityOf} from "@jsengine/engine/scene";
import {UiBox, UiImage, UiList, UiListRow, UiRect, UiText, UiTextField, UiTooltip, UiTreeViewRow, UiTreeViewState} from "@jsengine/engine/ui";
import {UiBoxPaint} from "@jsengine/engine/ui/boxPaint";
import type {UiMenuItem} from "@jsengine/engine/ui";
import {FOLDER_FILE_TYPE} from "../../model/fileTypeIcons";
import {builtInPictureSprite} from "./fileIconPictures";
import {READ_ONLY_GUEST_REASON} from "../../model/guestAccess";
import {EMPTY_FOLDER_TEXT, SEARCH_RESULTS_TEXT} from "../../model/projectListing";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppProjectItemPart, PROJECT_ITEM_PARTS} from "./projectComponents";
import {iconRgbOf, thumbnailSpriteOf} from "./projectItemLook";
import {EditorAppProjectPanel} from "./projectPanelResource";
import {ProjectTestWorld} from "./projectTestHarness";

const PIXEL_SIDE = 2;
const PIXEL_GREY = 200;
const RGBA_CHANNELS = 4;
const PIXELS = encodePpm(PIXEL_SIDE, PIXEL_SIDE, new Uint8Array(PIXEL_SIDE * PIXEL_SIDE * RGBA_CHANNELS).fill(PIXEL_GREY));
const FILES = {
    "scenes/main.scene.json": "{\"format\": \"jsengine-scene\", \"version\": 3, \"entities\": []}",
    "art/hero.ppm": PIXELS,
    "art/sprites/coin.ppm": PIXELS,
    "README.md": "readme",
};
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const DRAG_STEPS = 4;
const CHANGED_BADGE_HEX = "#ff0000";
const CHANGED_BADGE_RGB = Color.hex("#ff0000");
const HERO_IMAGE = "art/hero.ppm";
const MAIN_SCENE = "scenes/main.scene.json";
const OTHER_SCENE = "scenes/other.scene.json";
const ENTITY = 7;

describe("the editor app's Project panel", () => {
    let app: ProjectTestWorld;

    function folderRow(path: string): number {
        const row = app.component(app.entity("projectFolders"), UiTreeViewState).rowOfKey.get(path);
        if (row === undefined) throw new Error(`no folder row for ${path}`);
        return row;
    }

    function folderRect(path: string): UiRect {
        const tree = app.entity("projectFolders");
        let found: UiRect | undefined;
        new EntityQuery(app.world, [UiListRow, UiRect]).stream({read: {row: UiListRow, rect: UiRect}}, {includeEntity: true}).forEach(({entity, row, rect}) => {
            if (row.list === tree && row.index === folderRow(path) && app.world.entityManager.isEnabled(entity)) found = rect as UiRect;
        });
        if (found === undefined) throw new Error(`no shown folder row for ${path}`);
        return found;
    }

    async function key(pressed: Key, modifiers: Modifiers = NO_MODIFIERS): Promise<void> {
        await app.frame({type: "keyDown", key: pressed, repeat: false, ...modifiers}, {type: "keyUp", key: pressed, ...modifiers});
    }

    function menuLabels(): string[] {
        const items: readonly UiMenuItem[] = app.world.resources.getOrCreate(EditorAppProjectPanel).menu?.items ?? [];
        return items.map(item => item.kind === "separator" ? "-" : item.label);
    }

    beforeEach(async () => {
        app = new ProjectTestWorld(new MemoryPlatform());
        for (const [path, contents] of Object.entries(FILES)) await app.files.write(path, contents);
        await app.open();
    });

    afterEach(() => app.dispose());

    test("lists the root folder's folders then files as cells with badges, the folder tree and the path", async () => {
        expect(app.component(app.entity("projectItems"), UiList).rowCount).toBe(3);
        expect([app.partTexts(PROJECT_ITEM_PARTS.name), app.partTexts(PROJECT_ITEM_PARTS.badgeText)]).toEqual([["README.md", "art", "scenes"], ["DIR", "DIR", "MD"]]);
        expect(app.component(app.entity("projectPath"), UiText).text).toBe("fixture");
        expect(app.component(app.entity("projectFolders"), UiTreeViewState).rows.map(row => row.key)).toEqual(["", "art", "scenes"]);
    });

    test("the project's generated folder shows in neither the folder tree nor the cells", async () => {
        await app.files.write("generated/systems.ts", "export {}");
        await app.panel.reload();
        await app.settle();
        expect(app.panel.entries.some(entry => entry.path === "generated/systems.ts")).toBe(true);
        expect(app.component(app.entity("projectFolders"), UiTreeViewState).rows.map(row => row.key)).toEqual(["", "art", "scenes"]);
        expect(app.partTexts(PROJECT_ITEM_PARTS.name)).toEqual(["README.md", "art", "scenes"]);
    });

    test("a closed project leaves an empty panel: no cells, no folder tree and no path", async () => {
        app.project.close();
        await app.settle();
        expect(app.component(app.entity("projectItems"), UiList).rowCount).toBe(0);
        expect(app.component(app.entity("projectPath"), UiText).text).toBe("");
        expect(app.component(app.entity("projectFolders"), UiTreeViewState).rows).toEqual([]);
    });

    function partOf(path: string, wanted: string): Entity {
        let found: Entity | undefined;
        new EntityQuery(app.world, [EditorAppProjectItemPart]).stream({read: {part: EditorAppProjectItemPart}}, {includeEntity: true, includeDisabled: true}).forEach(({entity, part}) => {
            let node = parentEntityOf(app.world, entity);
            while (node !== undefined && node !== app.cellOf(path)) node = parentEntityOf(app.world, node);
            if (part.part === wanted && node !== undefined) found = entity;
        });
        if (found === undefined) throw new Error(`no ${wanted} for ${path}`);
        return found;
    }

    function heroSprite(): unknown {
        const entry = app.panel.fileEntry(HERO_IMAGE)!;
        const thumbnail = app.panel.thumbnails.peek(entry);
        return thumbnail?.kind === "image" ? thumbnailSpriteOf(thumbnail.image) : undefined;
    }

    test("folder tree rows carry a tinted folder picture in the window look and no badge in the cells look", async () => {
        const badges = (): UiTreeViewRow["badge"][] => {
            const found: UiTreeViewRow["badge"][] = [];
            new EntityQuery(app.world, [UiListRow, UiTreeViewRow]).stream({read: {row: UiListRow, treeRow: UiTreeViewRow}}, {includeEntity: true}).forEach(({row, treeRow}) => {
                if (row.list === app.entity("projectFolders")) found.push(treeRow.badge);
            });
            return found;
        };
        expect(badges().every(badge => badge === undefined)).toBe(true);
        insertRenderBackendMarker(app.world, "pixels");
        await app.settle();
        await app.settle();
        const folderRgb = iconRgbOf(app.project.fileIcons.iconOf(FOLDER_FILE_TYPE));
        expect(badges().length).toBeGreaterThan(0);
        expect(badges().every(badge => badge?.pictureOrNone?.image === builtInPictureSprite("folder", "tree") && badge?.pictureOrNone?.tint === folderRgb)).toBe(true);
        app.project.fileIcons.setPicture(FOLDER_FILE_TYPE, "star");
        await app.settle();
        expect(badges().every(badge => badge?.pictureOrNone?.image === builtInPictureSprite("star", "tree"))).toBe(true);
        app.project.fileIcons.setPicture(FOLDER_FILE_TYPE, HERO_IMAGE);
        await app.settle();
        await app.settle();
        expect(heroSprite()).toBeDefined();
        expect(badges().every(badge => badge?.pictureOrNone?.image === heroSprite() && badge?.pictureOrNone?.tint === Color.WHITE)).toBe(true);
    });

    test("in the cells look a changed file type keeps its text and takes the colour as the badge's background", async () => {
        app.project.fileIcons.setIcon(".md", {picture: "star", color: CHANGED_BADGE_HEX});
        await app.settle();
        expect(app.partTexts(PROJECT_ITEM_PARTS.badgeText)).toEqual(["DIR", "DIR", "MD"]);
        expect(app.component(partOf("README.md", PROJECT_ITEM_PARTS.badge), UiBox).background).toBe(TextColor.packedRgb(CHANGED_BADGE_RGB));
        expect(app.world.entityManager.isEnabled(partOf("README.md", PROJECT_ITEM_PARTS.badgeImage))).toBe(false);
    });

    test("the start scene's icon is outlined in both looks, and a cell's tooltip tells its kind, path and that it is the start scene", async () => {
        await app.files.write(OTHER_SCENE, FILES[MAIN_SCENE]);
        await app.panel.reload();
        app.panel.openFolder("scenes");
        await app.settle();
        const tooltip = (path: string): string => app.component(app.cellOf(path), UiTooltip).text;
        const border = (path: string): string => app.component(partOf(path, PROJECT_ITEM_PARTS.badge), UiBox).border;
        const outline = (path: string): string | undefined => app.world.entityManager.getComponent<UiBoxPaint>(partOf(path, PROJECT_ITEM_PARTS.badge), UiBoxPaint)?.hairlineEdges;
        expect([tooltip(MAIN_SCENE), tooltip(OTHER_SCENE)]).toEqual([`Scene: ${MAIN_SCENE} (the start scene)`, `Scene: ${OTHER_SCENE}`]);
        expect([border(MAIN_SCENE), border(OTHER_SCENE)]).toEqual(["single", "none"]);
        insertRenderBackendMarker(app.world, "pixels");
        await app.settle();
        await app.settle();
        expect([border(MAIN_SCENE), outline(MAIN_SCENE), outline(OTHER_SCENE)]).toEqual(["none", "all", undefined]);
    });

    test("in the window look each cell shows its type's tinted picture, and a changed picture or a project image refills it", async () => {
        insertRenderBackendMarker(app.world, "pixels");
        await app.settle();
        await app.settle();
        const image = (path: string): UiImage => app.component(partOf(path, PROJECT_ITEM_PARTS.badgeImage), UiImage);
        const icons = app.project.fileIcons;
        expect([image("README.md").image, image("README.md").tint]).toEqual([builtInPictureSprite("file-text", "grid"), iconRgbOf(icons.iconOfPath("README.md"))]);
        expect([image("art").image, image("art").fit]).toEqual([builtInPictureSprite("folder", "grid"), "stretch"]);
        expect(app.partTexts(PROJECT_ITEM_PARTS.badgeText)).toEqual([]);
        expect(app.component(partOf("README.md", PROJECT_ITEM_PARTS.badge), UiBox).background).toBe(TextColor.DEFAULT);
        icons.setIcon(".md", {picture: "star", color: CHANGED_BADGE_HEX});
        await app.settle();
        expect([image("README.md").image, image("README.md").tint]).toEqual([builtInPictureSprite("star", "grid"), CHANGED_BADGE_RGB]);
        icons.setPicture(".md", HERO_IMAGE);
        await app.settle();
        await app.settle();
        expect(heroSprite()).toBeDefined();
        expect([image("README.md").image, image("README.md").tint]).toEqual([heroSprite(), Color.WHITE]);
    });

    test("a folder tree click opens the folder; a double-clicked folder cell opens it too, and images get thumbnails", async () => {
        await app.click(app.cellOf("art"));
        expect(app.panel.selectedPaths).toEqual(["art"]);
        await app.doubleClick(app.cellOf("art"));
        await app.settle();
        expect([app.panel.currentFolder, app.component(app.entity("projectPath"), UiText).text]).toEqual(["art", "fixture / art"]);
        const thumbnails: Entity[] = [];
        new EntityQuery(app.world, [EditorAppProjectItemPart, UiImage]).stream({read: {image: UiImage}}, {includeEntity: true}).forEach(({entity, image}) => {
            if (image.image !== undefined && app.world.entityManager.isEnabled(entity)) thumbnails.push(entity);
        });
        expect(thumbnails.length).toBe(1);
        const rect = folderRect("scenes");
        await app.frame({type: "pointerMove", x: rect.x + 1, y: rect.y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x: rect.x + 1, y: rect.y, ...NO_MODIFIERS});
        await app.frame({type: "pointerUp", button: PointerButton.Left, x: rect.x + 1, y: rect.y, ...NO_MODIFIERS});
        expect(app.panel.currentFolder).toBe("scenes");
    });

    for (const look of ["cells", "pixels"] as const) {
        test(`a folder entered by double-clicking its cell shows only its own cells in the ${look} look`, async () => {
            insertRenderBackendMarker(app.world, look);
            await app.settle();
            expect(app.component(app.entity("projectItems"), UiList).rowCount).toBe(3);
            await app.doubleClick(app.cellOf("art"));
            await app.settle();
            expect([app.panel.currentFolder, app.component(app.entity("projectItems"), UiList).rowCount, app.partTexts(PROJECT_ITEM_PARTS.name)]).toEqual(["art", 2, ["hero.ppm", "sprites"]]);
            await app.doubleClick(app.cellOf("art/sprites"));
            await app.settle();
            expect([app.panel.currentFolder, app.component(app.entity("projectItems"), UiList).rowCount, app.partTexts(PROJECT_ITEM_PARTS.name)]).toEqual(["art/sprites", 1, ["coin.ppm"]]);
        });
    }

    test("the search field lists matches from every folder under Search results; an empty folder says so", async () => {
        app.component(app.entity("projectSearch"), UiTextField).text = "t:image";
        await app.settle();
        expect([app.partTexts(PROJECT_ITEM_PARTS.name), app.component(app.entity("projectPath"), UiText).text]).toEqual([["coin.ppm", "hero.ppm"], SEARCH_RESULTS_TEXT]);
        app.component(app.entity("projectSearch"), UiTextField).text = "";
        await app.files.makeDirectory("empty");
        await app.panel.reload();
        app.panel.openFolder("empty");
        await app.settle();
        expect(app.component(app.entity("projectEmpty"), UiText).text).toBe(EMPTY_FOLDER_TEXT);
    });

    test("F2 renames through the text prompt, Ctrl+D duplicates and Delete asks before deleting, each undoable", async () => {
        await app.click(app.cellOf("README.md"));
        await app.focus(app.entity("projectItems"));
        await key(Key.F2);
        await app.frame({type: "text", text: "NOTES.md"});
        await key(Key.Enter);
        await app.settle();
        expect([app.files.files.has("NOTES.md"), app.panel.selectedPaths]).toEqual([true, ["NOTES.md"]]);
        await app.focus(app.entity("projectItems"));
        await key(Key.D, CTRL);
        await app.settle();
        expect(app.files.files.has("NOTES 1.md")).toBe(true);
        await app.focus(app.entity("projectItems"));
        await key(Key.Delete);
        await key(Key.Enter);
        await app.settle();
        expect([app.files.files.has("NOTES 1.md"), app.workspace.undo.undoLabel]).toEqual([false, "Delete NOTES 1.md"]);
        await app.workspace.undoLast();
        expect(app.files.files.has("NOTES 1.md")).toBe(true);
    });

    test("a guest's F2 on a file says why it is not renamed, and the letters typed after it are taken as its name", async () => {
        Object.defineProperty(app.workspace, "readOnly", {value: true});
        await app.click(app.cellOf("README.md"));
        await app.focus(app.entity("projectItems"));
        await key(Key.F2);
        const {commands} = app.world.resources.getOrCreate(EditorAppProject);
        expect([app.workspace.status.text, commands.refusedRename.takesNameKey({type: "keyDown", key: Key.W, repeat: false, ...NO_MODIFIERS}, app.world.platform.now())]).toEqual([`Rename: ${READ_ONLY_GUEST_REASON}`, true]);
    });

    test("New Folder asks for a name and creates it in the shown folder", async () => {
        await app.click(app.entity("projectNewFolder"));
        await app.frame({type: "text", text: "levels"});
        await key(Key.Enter);
        await app.settle();
        expect([app.files.directories.has("levels"), app.workspace.undo.undoLabel]).toEqual([true, "Create Folder"]);
    });

    test("a cell's context menu comes from the shared item menu, and the empty grid's from the folder menu", async () => {
        const rect = app.component(app.cellOf("scenes"), UiRect);
        await app.frame({type: "pointerMove", x: rect.x + 1, y: rect.y + 1, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Right, x: rect.x + 1, y: rect.y + 1, ...NO_MODIFIERS},
            {type: "pointerUp", button: PointerButton.Right, x: rect.x + 1, y: rect.y + 1, ...NO_MODIFIERS});
        expect(menuLabels()).toEqual(["New Folder", "New Scene", "New Blueprint", "Create", "-", "Show in Explorer", "-", "Rename", "Duplicate", "Delete"]);
        app.panel.openFolder("scenes");
        await app.settle();
        const scene = app.component(app.cellOf("scenes/main.scene.json"), UiRect);
        await app.frame({type: "pointerDown", button: PointerButton.Right, x: scene.x + 1, y: scene.y + 1, ...NO_MODIFIERS}, {type: "pointerUp", button: PointerButton.Right, x: scene.x + 1, y: scene.y + 1, ...NO_MODIFIERS});
        expect(menuLabels().slice(0, 3)).toEqual(["Open", "Open Scene Additive", "Set as Start Scene"]);
    });

    test("a file dragged from the grid onto a folder in the tree moves there in one undo step, without taking the Inspector from the selected entity", async () => {
        app.workspace.select([ENTITY]);
        const start = app.component(app.cellOf("README.md"), UiRect), end = folderRect("art");
        const x = start.x + 1, y = start.y + 1, endX = end.x + 1, endY = end.y + end.height * HALF;
        await app.frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        for (let step = 1; step <= DRAG_STEPS; step++) await app.frame({type: "pointerMove", x: x + (endX - x) * step / DRAG_STEPS, y: y + (endY - y) * step / DRAG_STEPS, ...NO_MODIFIERS});
        expect([app.workspace.selection, app.workspace.inspectedFile, app.workspace.drag?.kind]).toEqual([[ENTITY], undefined, "asset"]);
        await app.frame({type: "pointerUp", button: PointerButton.Left, x: endX, y: endY, ...NO_MODIFIERS});
        await app.settle();
        expect([app.files.files.has("art/README.md"), app.workspace.undo.undoLabel, app.workspace.drag]).toEqual([true, "Move", undefined]);
    });

    test("clicking the file that is still selected inspects it again after an entity was selected", async () => {
        await app.click(app.cellOf("README.md"));
        app.workspace.select([ENTITY]);
        await app.settle();
        expect(app.workspace.inspectedFile).toBeUndefined();
        await app.click(app.cellOf("README.md"));
        expect([app.workspace.inspectedFile?.path, app.workspace.selection]).toEqual(["README.md", []]);
    });
});
