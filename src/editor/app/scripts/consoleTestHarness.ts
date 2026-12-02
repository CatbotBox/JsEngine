import {createSystems, EntityQuery, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Camera, ScreenSize, TextColor} from "@jsengine/engine/rendering";
import {ComponentSchemaRegistry, deserializeInto, parseSceneDocument, platformSceneAssetLoader, PrefabAsset, prefabSpawnerOf, registerEngineComponentSchemas, registerSchemaEntries} from "@jsengine/engine/scene";
import type {Platform} from "@jsengine/engine/platform";
import {Parent} from "@jsengine/engine/translation";
import {UI_BUTTON_SYSTEMS, UI_INPUT_SYSTEMS, UI_LIST_SYSTEMS, UI_SCROLL_LAYOUT_SYSTEMS, UI_TOGGLE_SYSTEMS, UiHost, UiList, UiListRow, UiText} from "@jsengine/engine/ui";
import type {UiHostMembers} from "@jsengine/engine/ui";
import consoleRowPrefab from "../prefabs/consoleRow.prefab.json";
import {EditorAppConsoleRowPart} from "./components";
import {EditorAppConsoleCopySystem} from "./consoleCopy";
import {EditorAppConsoleHeaderSystem} from "./consoleHeader";
import {EditorAppConsoleListSystem} from "./consoleList";
import {CONSOLE_SCHEMAS, consolePanelDocument} from "./consolePanelDocument";
import {EditorAppConsoleRowFillSystem} from "./consoleRowFill";

export interface ShownConsoleRow {
    readonly index: number;
    readonly parts: Readonly<Record<string, string>>;
    readonly textColor: TextColor;
}

export const CONSOLE_SCREEN_WIDTH = 120;
export const CONSOLE_SCREEN_HEIGHT = 12;

const ROW_PREFAB_PATH = "prefabs/consoleRow.prefab.json";
const LIST_NAME = "consoleRows";
const TEXT_PART = "text";
const MARKER_PART = "marker";
const UNNAMED = "";
const SETTLE_STEPS = 4;

export class ConsoleTestWorld {
    public readonly world: World;
    private readonly named = new Map<string, Entity>();

    public constructor(platform: Platform, uiHostOrNone?: UiHostMembers) {
        const world = this.world = new World({platform});
        if (uiHostOrNone !== undefined) world.resources.insert(new UiHost(uiHostOrNone));
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_TOGGLE_SYSTEMS, ...UI_LIST_SYSTEMS,
            EditorAppConsoleHeaderSystem, EditorAppConsoleListSystem, EditorAppConsoleCopySystem, EditorAppConsoleRowFillSystem]);
        const screenSize = world.entityManager.getComponent<ScreenSize>(world.entityManager.createEntity("camera", [new Camera()]), ScreenSize)!;
        screenSize.x = CONSOLE_SCREEN_WIDTH;
        screenSize.y = CONSOLE_SCREEN_HEIGHT;
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        registerSchemaEntries(registry, CONSOLE_SCHEMAS);
        prefabSpawnerOf(world, registry, platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate}));
        const document = consolePanelDocument();
        const loaded = deserializeInto(world, registry, document);
        document.entities.forEach((entity, index) => this.named.set(entity.name ?? UNNAMED, loaded.entities[index]));
        world.entityManager.getComponent<UiList>(this.list, UiList)!.rowPrefab = new PrefabAsset(ROW_PREFAB_PATH, parseSceneDocument(consoleRowPrefab));
    }

    public get list(): Entity {
        return this.entity(LIST_NAME);
    }

    public entity(name: string): Entity {
        const found = this.named.get(name);
        if (found === undefined) throw new Error(`the console panel has no entity named ${name}`);
        return found;
    }

    public settle(): void {
        for (let step = 0; step < SETTLE_STEPS; step++) this.world.step();
    }

    public markerOf(index: number): Entity {
        const entityManager = this.world.entityManager;
        let found: Entity | undefined;
        new EntityQuery(this.world, [EditorAppConsoleRowPart, Parent]).stream({read: {part: EditorAppConsoleRowPart, parent: Parent}}, {includeEntity: true}).forEach(({entity, part, parent}) => {
            const row = entityManager.getComponent<UiListRow>(parent.entity, UiListRow);
            if (part.part === MARKER_PART && row?.index === index && entityManager.isEnabled(parent.entity)) found = entity;
        });
        if (found === undefined) throw new Error(`no shown row holds line ${index}`);
        return found;
    }

    public shownRows(): ShownConsoleRow[] {
        const entityManager = this.world.entityManager;
        const rows = new Map<number, {parts: Record<string, string>, textColor: TextColor}>();
        new EntityQuery(this.world, [EditorAppConsoleRowPart, UiText, Parent]).stream({read: {part: EditorAppConsoleRowPart, text: UiText, parent: Parent}}).forEach(({part, text, parent}) => {
            const row = entityManager.getComponent<UiListRow>(parent.entity, UiListRow);
            if (row === undefined || !entityManager.isEnabled(parent.entity)) return;
            const shown = rows.get(row.index) ?? {parts: {}, textColor: TextColor.DEFAULT};
            shown.parts[part.part] = text.text;
            if (part.part === TEXT_PART) shown.textColor = text.foreground;
            rows.set(row.index, shown);
        });
        return [...rows].sort(([a], [b]) => a - b).map(([index, shown]) => ({index, ...shown}));
    }
}
