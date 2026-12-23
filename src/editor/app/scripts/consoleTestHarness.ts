import {createSystems, EntityQuery, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {insertRenderBackendMarker, TextColor} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import type {SchemaEntry} from "@jsengine/engine/scene";
import type {Platform} from "@jsengine/engine/platform";
import {Parent} from "@jsengine/engine/translation";
import {UI_BUTTON_SYSTEMS, UI_INPUT_SYSTEMS, UI_LIST_SYSTEMS, UI_SCROLL_LAYOUT_SYSTEMS, UI_TOGGLE_SYSTEMS, UiHost, UiListRow, UiText} from "@jsengine/engine/ui";
import type {UiHostMembers} from "@jsengine/engine/ui";
import consoleRowPrefab from "../prefabs/consoleRow.prefab.json";
import {loadAppPanel} from "./appPanelLoading";
import {
    EditorAppConsole, EditorAppConsoleClear, EditorAppConsoleCollapse, EditorAppConsoleCollapseButton, EditorAppConsoleCount, EditorAppConsoleCountPill, EditorAppConsoleLevelFilter,
    EditorAppConsoleLevelToggle, EditorAppConsoleRowPart, EditorAppConsoleSearch,
} from "./components";
import {EditorAppConsoleCopySystem} from "./consoleCopy";
import {EditorAppConsoleHeaderSystem} from "./consoleHeader";
import {EditorAppConsoleListSystem} from "./consoleList";
import {EditorAppConsoleRowFillSystem} from "./consoleRowFill";
import {EditorAppLookSystem} from "./editorAppLookSystem";
import {EditorAppLookDetailsSystem} from "./lookDetailsSystem";
import {EditorAppLookSpacingSystem} from "./lookSpacingSystem";

const CONSOLE_SCHEMAS: readonly SchemaEntry[] = [
    {kind: "component", ctor: EditorAppConsole, name: "EditorAppConsole", fields: []},
    {kind: "component", ctor: EditorAppConsoleRowPart, name: "EditorAppConsoleRowPart", fields: [{key: "part", kind: "string", nullable: false}]},
    {kind: "component", ctor: EditorAppConsoleLevelToggle, name: "EditorAppConsoleLevelToggle", fields: [{key: "level", kind: "string", nullable: false}]},
    {kind: "component", ctor: EditorAppConsoleCollapse, name: "EditorAppConsoleCollapse", fields: []},
    {kind: "component", ctor: EditorAppConsoleSearch, name: "EditorAppConsoleSearch", fields: []},
    {kind: "component", ctor: EditorAppConsoleClear, name: "EditorAppConsoleClear", fields: []},
    {kind: "component", ctor: EditorAppConsoleLevelFilter, name: "EditorAppConsoleLevelFilter", fields: [{key: "level", kind: "string", nullable: false}]},
    {kind: "component", ctor: EditorAppConsoleCollapseButton, name: "EditorAppConsoleCollapseButton", fields: []},
    {kind: "component", ctor: EditorAppConsoleCountPill, name: "EditorAppConsoleCountPill", fields: [{key: "level", kind: "string", nullable: false}]},
    {kind: "component", ctor: EditorAppConsoleCount, name: "EditorAppConsoleCount", fields: [{key: "level", kind: "string", nullable: false}]},
];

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
const CONSOLE_PANEL_NAME = "consolePanel";
const SETTLE_STEPS = 4;

export class ConsoleTestWorld {
    public readonly world: World;
    private readonly named: ReadonlyMap<string, Entity>;

    public constructor(platform: Platform, uiHostOrNone?: UiHostMembers, lookBackendOrNone?: RenderBackendKind) {
        const world = this.world = new World({platform});
        if (uiHostOrNone !== undefined) world.resources.insert(new UiHost(uiHostOrNone));
        if (lookBackendOrNone !== undefined) insertRenderBackendMarker(world, lookBackendOrNone);
        const lookSystems = lookBackendOrNone === undefined ? [] : [EditorAppLookSystem, EditorAppLookDetailsSystem, EditorAppLookSpacingSystem];
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_TOGGLE_SYSTEMS, ...UI_LIST_SYSTEMS, ...lookSystems,
            EditorAppConsoleHeaderSystem, EditorAppConsoleListSystem, EditorAppConsoleCopySystem, EditorAppConsoleRowFillSystem]);
        this.named = loadAppPanel(world, {
            panelName: CONSOLE_PANEL_NAME,
            schemas: CONSOLE_SCHEMAS,
            list: {name: LIST_NAME, rowPrefabPath: ROW_PREFAB_PATH, rowPrefabDocument: consoleRowPrefab},
            screenWidth: CONSOLE_SCREEN_WIDTH,
            screenHeight: CONSOLE_SCREEN_HEIGHT,
        });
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
