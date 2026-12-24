import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {EntityQuery, NULL_ENTITY} from "@jsengine/engine/core";
import type {Component, ComponentCtor, Entity} from "@jsengine/engine/core";
import {Input, Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import type {InputEvent, Modifiers} from "@jsengine/engine/input";
import {setTreeNodeExpanded, UiInteractable, UiListRow, UiListSelection, UiRect, UiText, UiTextField, UiTreeView, UiTreeViewState} from "@jsengine/engine/ui";
import type {UiMenuItem} from "@jsengine/engine/ui";
import {CollabRole} from "../../project/collabProtocol";
import {DEFAULT_ENTITY_NAME} from "../../model/editorWorkspace";
import {assetDragPayload} from "../../model/projectDrops";
import {assetDropAt} from "./hierarchyDropTargets";
import {EditorAppHierarchyPanel} from "./hierarchyPanelState";
import {HierarchyTestWorld} from "./hierarchyTestHarness";
import {insertRenderBackendMarker} from "@jsengine/engine/rendering";
import {HALF} from "@jsengine/engine/math";

const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const ALT: Modifiers = {...NO_MODIFIERS, alt: true};
const INDENT = "  ";
const SCENE_ROW = 0;
const DRAG_STEPS = 4;
const COLLAPSED = false;
const ROW_PADDING_COLUMNS = 1;

describe("the editor app's Hierarchy panel", () => {
    let hierarchy: HierarchyTestWorld;
    let camera: Entity, player: Entity, sword: Entity, shield: Entity, unnamed: Entity;

    function component<T extends Component>(entity: Entity, ctor: ComponentCtor<T>): T {
        return hierarchy.world.entityManager.getComponent<T>(entity, ctor)!;
    }

    function treeState(): UiTreeViewState {
        return component(hierarchy.tree, UiTreeViewState);
    }

    function shownRows(): string[] {
        const tree = hierarchy.world.resources.getOrCreate(EditorAppHierarchyPanel).tree;
        return treeState().rows.map(row => `${INDENT.repeat(row.depth)}${tree.labelOf(hierarchy.tree, row.key)}`);
    }

    function rowOf(entity: Entity): number {
        return treeState().rowOfKey.get(entity)!;
    }

    function rowRect(index: number): UiRect {
        let found: UiRect | undefined;
        new EntityQuery(hierarchy.world, [UiListRow, UiRect]).stream({read: {row: UiListRow, rect: UiRect}}, {includeEntity: true}).forEach(({entity, row, rect}) => {
            if (row.list === hierarchy.tree && row.index === index && hierarchy.world.entityManager.isEnabled(entity)) found = rect as UiRect;
        });
        if (found === undefined) throw new Error(`no shown row ${index}`);
        return found;
    }

    function frame(...events: readonly InputEvent[]): void {
        const input = hierarchy.world.resources.getOrCreate(Input);
        for (const event of events) input.enqueue(event);
        hierarchy.world.step();
    }

    async function press(index: number, button: PointerButton = PointerButton.Left, modifiers: Modifiers = NO_MODIFIERS): Promise<void> {
        await pressAt(rowRect(index), button, modifiers);
    }

    async function pressEntity(entity: Entity): Promise<void> {
        await pressAt(component(entity, UiRect), PointerButton.Left, NO_MODIFIERS);
    }

    async function pressAt(rect: UiRect, button: PointerButton, modifiers: Modifiers): Promise<void> {
        const x = rect.x + rect.width * HALF, y = rect.y + rect.height * HALF;
        frame({type: "pointerMove", x, y, ...modifiers}, {type: "pointerDown", button, x, y, ...modifiers});
        frame({type: "pointerUp", button, x, y, ...modifiers});
        await hierarchy.settle();
    }

    async function pressDisclosure(index: number): Promise<void> {
        const rect = rowRect(index);
        const indent = component(hierarchy.tree, UiTreeView).indentColumns;
        const x = rect.x + ROW_PADDING_COLUMNS + treeState().rows[index].depth * indent + HALF, y = rect.y + rect.height * HALF;
        frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        frame({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        await hierarchy.settle();
    }

    async function key(pressed: Key, modifiers: Modifiers = NO_MODIFIERS): Promise<void> {
        frame({type: "keyDown", key: pressed, repeat: false, ...modifiers});
        await hierarchy.settle();
    }

    async function typed(text: string): Promise<void> {
        frame({type: "text", text});
        await hierarchy.settle();
    }

    async function drag(from: number, to: number): Promise<void> {
        const start = rowRect(from), end = rowRect(to);
        const x = start.x + start.width * HALF, startY = start.y + start.height * HALF, endY = end.y + end.height * HALF;
        frame({type: "pointerMove", x, y: startY, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x, y: startY, ...NO_MODIFIERS});
        for (let step = 1; step <= DRAG_STEPS; step++) frame({type: "pointerMove", x, y: startY + (endY - startY) * step / DRAG_STEPS, ...NO_MODIFIERS});
        frame({type: "pointerUp", button: PointerButton.Left, x, y: endY, ...NO_MODIFIERS});
        await hierarchy.settle();
    }

    function menuItems(): readonly UiMenuItem[] {
        return hierarchy.world.resources.getOrCreate(EditorAppHierarchyPanel).menu?.items ?? [];
    }

    function menuLabels(): string[] {
        return menuItems().map(item => item.kind === "separator" ? "-" : item.disabled === true ? `(${item.label})` : item.label);
    }

    beforeEach(async () => {
        hierarchy = new HierarchyTestWorld(new MemoryPlatform());
        const world = hierarchy.editorWorld;
        camera = world.add("camera");
        player = world.add("player");
        sword = world.add("sword", player, ["Sprite"]);
        shield = world.add("shield", player);
        unnamed = world.add(null, null, ["SpriteAnimator"]);
        await hierarchy.open();
    });

    afterEach(() => hierarchy.dispose());

    test("shows one root per scene over its entity tree, counts the entities, and its search keeps the ancestors of matches", async () => {
        expect(shownRows()).toEqual(["Untitled", "  camera", "  player", "    sword", "    shield", `  Entity ${unnamed}`]);
        expect(component(hierarchy.entity("hierarchyCount"), UiText).text).toBe("5 entities");
        const search = component(hierarchy.entity("hierarchySearch"), UiTextField);
        search.text = "sword";
        await hierarchy.settle();
        expect(shownRows()).toEqual(["Untitled", "  player", "    sword"]);
        search.text = "t:sprite";
        await hierarchy.settle();
        expect(shownRows()).toEqual(["Untitled", "  player", "    sword", `  Entity ${unnamed}`]);
        search.text = "";
        await hierarchy.settle();
        expect(shownRows().length).toBe(6);
    });

    test("a row in t: search results collapses and expands from its arrow, and clearing the search brings back the tree's own collapses", async () => {
        setTreeNodeExpanded(hierarchy.world, hierarchy.tree, player, COLLAPSED);
        await hierarchy.settle();
        const before = ["Untitled", "  camera", "  player", `  Entity ${unnamed}`];
        expect(shownRows()).toEqual(before);
        const search = component(hierarchy.entity("hierarchySearch"), UiTextField);
        search.text = "t:sprite";
        await hierarchy.settle();
        expect(shownRows()).toEqual(["Untitled", "  player", "    sword", `  Entity ${unnamed}`]);
        await pressDisclosure(rowOf(player));
        expect(shownRows()).toEqual(["Untitled", "  player", `  Entity ${unnamed}`]);
        expect(treeState().rows[rowOf(player)].expanded).toBe(false);
        await pressDisclosure(rowOf(player));
        expect(shownRows()).toEqual(["Untitled", "  player", "    sword", `  Entity ${unnamed}`]);
        await pressDisclosure(SCENE_ROW);
        expect(shownRows()).toEqual(["Untitled"]);
        search.text = "";
        await hierarchy.settle();
        expect(shownRows()).toEqual(before);
    });

    test("the window look counts entities in the upper-case Hierarchy caption", async () => {
        insertRenderBackendMarker(hierarchy.world, "pixels");
        await hierarchy.settle();
        expect(component(hierarchy.entity("hierarchyCount"), UiText).text).toBe("HIERARCHY (5)");
    });

    test("clicked rows select in the workspace with the cursor row as primary, and the workspace's selection selects and reveals rows", async () => {
        await press(rowOf(sword));
        await press(rowOf(camera), PointerButton.Left, CTRL);
        expect(hierarchy.workspace.selection).toEqual([sword, camera]);
        await press(SCENE_ROW);
        expect(hierarchy.workspace.selection).toEqual([]);
        setTreeNodeExpanded(hierarchy.world, hierarchy.tree, player, COLLAPSED);
        await hierarchy.settle();
        expect(shownRows().includes("    shield")).toBe(false);
        hierarchy.workspace.select([camera, shield]);
        await hierarchy.settle();
        const selection = component(hierarchy.tree, UiListSelection);
        expect([selection.selected, selection.cursor]).toEqual([[rowOf(camera), rowOf(shield)], rowOf(shield)]);
    });

    test("dragging a row onto another reparents it through planMoves, and Alt+Up reorders; each is one undo step for Ctrl+Z and Ctrl+Y", async () => {
        await drag(rowOf(unnamed), rowOf(player));
        expect(hierarchy.editorWorld.childrenOf(player)).toEqual([sword, shield, unnamed]);
        expect(shownRows().slice(2)).toEqual(["  player", "    sword", "    shield", `    Entity ${unnamed}`]);
        await press(rowOf(shield));
        await key(Key.Up, ALT);
        expect(hierarchy.editorWorld.childrenOf(player)).toEqual([shield, sword, unnamed]);
        await key(Key.Z, CTRL);
        await key(Key.Z, CTRL);
        expect([hierarchy.editorWorld.childrenOf(null), hierarchy.editorWorld.childrenOf(player)]).toEqual([[camera, player, unnamed], [sword, shield]]);
        await key(Key.Y, CTRL);
        expect(hierarchy.editorWorld.childrenOf(player)).toEqual([sword, shield, unnamed]);
    });

    test("a scene row cannot be dragged and nothing drops into its own subtree", async () => {
        await drag(SCENE_ROW, rowOf(camera));
        await drag(rowOf(player), rowOf(sword));
        expect(hierarchy.editorWorld.requests.filter(request => request.op === "setParent")).toEqual([]);
        expect(shownRows()).toEqual(["Untitled", "  camera", "  player", "    sword", "    shield", `  Entity ${unnamed}`]);
    });

    test("F2 opens the rename field and Enter renames through the workspace as one undo step; an unnamed entity's label submitted unchanged keeps it unnamed", async () => {
        await press(rowOf(sword));
        await key(Key.F2);
        expect(treeState().renameField).not.toBe(NULL_ENTITY);
        await typed("blade");
        await key(Key.Enter);
        expect([hierarchy.editorWorld.nameOf(sword), shownRows()[3]]).toEqual(["blade", "    blade"]);
        await key(Key.Z, CTRL);
        expect(hierarchy.editorWorld.nameOf(sword)).toBe("sword");
        await press(rowOf(unnamed));
        await press(rowOf(unnamed));
        expect(treeState().renameField).not.toBe(NULL_ENTITY);
        await key(Key.Enter);
        expect(hierarchy.editorWorld.requests.filter(request => request.op === "renameEntity" && request.entity === unnamed)).toEqual([]);
        expect(hierarchy.editorWorld.nameOf(unnamed)).toBe(null);
    });

    test("the context menu on an entity selects it and offers the hierarchy commands; choosing Rename opens its rename field", async () => {
        await press(rowOf(sword));
        await press(rowOf(shield), PointerButton.Right);
        expect(hierarchy.workspace.selection).toEqual([shield]);
        expect(menuLabels()).toEqual(["Create Empty", "Create Empty Child", "-", "Cut", "Copy", "(Paste)", "Duplicate", "Rename", "Delete"]);
        const paste = menuItems().find(item => item.label === "Paste")!;
        expect([paste.disabledReason, paste.shortcut]).toEqual(["Nothing copied yet", "Ctrl+V"]);
        const rename = menuItems().find(item => item.label === "Rename")!;
        expect(hierarchy.world.resources.getOrCreate(EditorAppHierarchyPanel).menu!.run(rename.id)).toBe(true);
        await hierarchy.settle();
        expect(component(treeState().renameField, UiTextField).text).toBe("shield");
    });

    test("the context menu on a scene row offers the scene commands, and the + button asks the world for an empty entity", async () => {
        await press(SCENE_ROW);
        await key(Key.F10, SHIFT);
        expect(menuLabels()).toEqual(["(Set Active Scene)", "-", "Save Scene", "Save Scene As…", "-", "(Unload Scene)", "(Remove Scene)", "-", "(Set as Start Scene)"]);
        await pressEntity(hierarchy.entity("hierarchyCreate"));
        expect(hierarchy.editorWorld.requests.filter(request => request.op === "createEntity")).toEqual([{op: "createEntity", name: DEFAULT_ENTITY_NAME}]);
    });

    test("the + button is disabled for a guest", async () => {
        const isDisabled = (): boolean => component(hierarchy.entity("hierarchyCreate"), UiInteractable).disabled;
        expect(isDisabled()).toBe(false);
        await hierarchy.open({role: CollabRole.Guest});
        expect(isDisabled()).toBe(true);
    });

    test("an image, mesh or prefab dragged from the Project panel drops into the active scene; a scene file does not", () => {
        const view = hierarchy.tree;
        const tree = hierarchy.world.resources.getOrCreate(EditorAppHierarchyPanel).tree;
        const workspace = hierarchy.workspace;
        workspace.drag = assetDragPayload([], "art/hero.png", "image");
        const onScene = assetDropAt(hierarchy.world, view, tree, workspace, SCENE_ROW, "onto");
        const intoPlayer = assetDropAt(hierarchy.world, view, tree, workspace, rowOf(player), "onto");
        workspace.drag = assetDragPayload([], "scenes/level.scene.json", "scene");
        const scene = assetDropAt(hierarchy.world, view, tree, workspace, SCENE_ROW, "onto");
        expect([onScene?.path, onScene?.drop.target.parent, intoPlayer?.drop.target.parent, scene]).toEqual(["art/hero.png", null, player, undefined]);
    });
});
