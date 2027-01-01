import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION} from "../../engine/scene/dataAssetDocument";
import {FIRST_SCENE_ENTITY_ID, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION, sceneDocumentText} from "../../engine/scene/sceneDocument";
import type {SceneEntityRecord, SceneFieldValues} from "../../engine/scene/sceneDocument";
import type {ProjectResourceBinding} from "../../engine/project/projectManifest";

export const STARTER_CONFIG: ProjectResourceBinding = {type: "GameConfig", path: "assets/game.asset.json"};
export const MENUS_SCRIPT_FILE = "scripts/menus.ts";
export const MENU_PREFAB_FILES = {titleMenu: "prefabs/titleMenu.prefab.json", pauseMenu: "prefabs/pauseMenu.prefab.json", settingsMenu: "prefabs/settingsMenu.prefab.json"} as const;

type MenuName = keyof typeof MENU_PREFAB_FILES;
type Components = SceneEntityRecord["components"];

interface MenuNode {
    readonly name: string;
    readonly components: Components;
    readonly children?: readonly MenuNode[];
}

const JSON_INDENT_SPACES = 2;
const ENABLED = true;
const ACCENT = "#40c0ff";
const MENU_ORDER = 10;
const LABEL_COLUMNS = 14;
const QUIT_BUTTON = "Quit";

function button(action: string, text: string): MenuNode {
    return {name: `${action}Button`, components: {UiText: {text, alignX: "center"}, UiButton: {}, MenuButton: {action}, ...action === QUIT_BUTTON ? {QuitOffer: {}} : {}}};
}

function setting(row: SceneFieldValues & {readonly field: string}, label: string, widget: Components): MenuNode {
    return {
        name: row.field, components: {UiLayout: {direction: "row", gap: 2}, SettingRow: row}, children: [
            {name: `${row.field}Label`, components: {UiText: {text: label}, UiSize: {widthMode: "fixed", width: LABEL_COLUMNS}, UiButton: {}, MenuButton: {action: "Change", cue: "None"}}},
            {name: `${row.field}Value`, components: {UiText: {text: ""}, UiButton: {}, ...widget, UiFocusable: {tabIndex: -1, focusOnClick: false}, SettingValue: {}}},
        ],
    };
}

const MENU_LINES: Readonly<Record<MenuName, {readonly title: string, readonly lines: readonly MenuNode[]}>> = {
    titleMenu: {title: "MY GAME", lines: [button("Play", "PLAY"), button("Settings", "SETTINGS"), button(QUIT_BUTTON, "QUIT")]},
    pauseMenu: {title: "PAUSED", lines: [button("Play", "RESUME"), button("Settings", "SETTINGS"), button("Title", "QUIT TO TITLE")]},
    settingsMenu: {
        title: "SETTINGS", lines: [
            setting({field: "speed", kind: "Number", step: 0.25, min: 0.5, max: 2, decimals: 2, format: "x{value}"}, "speed", {UiSlider: {}}),
            setting({field: "fullscreen", kind: "Fullscreen"}, "fullscreen", {UiToggle: {}}),
            setting({field: "keepScreenOn", kind: "KeepScreenOn"}, "keep screen on", {UiToggle: {}}),
            button("Reset", "RESET TO DEFAULTS"), button("Back", "BACK"),
        ],
    },
};

function addNode(records: SceneEntityRecord[], node: MenuNode, parentOrRoot: Components): void {
    const id = FIRST_SCENE_ENTITY_ID + records.length;
    records.push({id, name: node.name, enabled: ENABLED, components: {...parentOrRoot, ...node.components}});
    for (const child of node.children ?? []) addNode(records, child, {Parent: {entity: id}});
}

export function menuPrefabText(menu: MenuName): string {
    const {title, lines} = MENU_LINES[menu], records: SceneEntityRecord[] = [];
    const heading: MenuNode = {name: "title", components: {UiText: {text: title, alignX: "center", foreground: ACCENT}}};
    const panel: MenuNode = {
        name: "panel",
        components: {
            UiLayout: {direction: "column", align: "stretch", gap: 1, paddingLeft: 3, paddingTop: 1, paddingRight: 3, paddingBottom: 1},
            UiBox: {background: "#10141a", border: "double", borderColor: ACCENT}, UiFocusScope: {},
        },
        children: [heading, ...lines],
    };
    addNode(records, {name: menu, components: {MenuRoot: {}, UiSortOrder: {order: MENU_ORDER}, UiBlocksGameInput: {}, UiLayout: {direction: "column", justify: "center", align: "center"}}, children: [panel]}, {});
    return sceneDocumentText({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: records});
}

export function starterConfigText(): string {
    const menus = Object.entries(MENU_PREFAB_FILES);
    return JSON.stringify({
        format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: STARTER_CONFIG.type,
        schema: {speed: "number", fullscreen: "boolean", keepScreenOn: "boolean", ...Object.fromEntries(menus.map(([menu]) => [menu, "asset<prefab>"]))},
        fields: {speed: 1, fullscreen: false, keepScreenOn: true, ...Object.fromEntries(menus.map(([menu, path]) => [menu, {path}]))},
    }, null, JSON_INDENT_SPACES) + "\n";
}

const MENUS_SCRIPT = `import {BeforeTranslationSystemGroup, commandBufferOf, Component, ENTITIES_INCLUDING_DISABLED, HeldSystems, Resource, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {resetGameSettings, useGameSettings} from "@jsengine/engine/gameSettings";
import {quitWhereOffered} from "@jsengine/engine/hostWindow";
import {Input} from "@jsengine/engine/input";
import {requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {destroyWithDescendants} from "@jsengine/engine/translation";
import {GameMenu, MenuButtonComponent} from "@jsengine/engine/ui/gameMenu";
import {GameConfig} from "../generated/resources";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {PlayerMovementSystem} from "./playerMovement";

const CONFIG_FILE = "${STARTER_CONFIG.path}";
const GAME_SYSTEMS: readonly SystemCtor<System>[] = [PlayerMovementSystem];
const NO_SYSTEMS: readonly SystemCtor<System>[] = [];

export const MenuAction = {
    Play: "Play",
    Settings: "Settings",
    Title: "Title",
    Quit: "Quit",
    Change: "Change",
    Reset: "Reset",
    Back: "Back",
} as const;

export type MenuAction = typeof MenuAction[keyof typeof MenuAction];

export class MenuButton extends MenuButtonComponent {
    public action: MenuAction = MenuAction.Play;
}

export class MenuRoot extends Component {
}

export const OpenMenu = {
    None: "None",
    Title: "Title",
    Pause: "Pause",
} as const;

export type OpenMenu = typeof OpenMenu[keyof typeof OpenMenu];

export class MenuState extends Resource {
    public open: OpenMenu = OpenMenu.Title;
}

export class MenuSystem extends System {
    private readonly _menuRoots = this.createEntityQuery([MenuRoot]);
    private readonly _title = new GameMenu(this, MenuButton);
    private readonly _pause = new GameMenu(this, MenuButton);
    private readonly _settings = new GameMenu(this, MenuButton);
    private readonly _held = new HeldSystems();
    private _actions!: ProjectInputActions;
    private _started = false;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return GAME_SYSTEMS;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(GameConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (!this._started) this.start();
        else if (this._settings.isOpen) this.choose(this._settings.run(MenuAction.Back));
        else if (this._title.isOpen) this.choose(this._title.run());
        else if (this._pause.isOpen) this.choose(this._pause.run(MenuAction.Play));
        else if (this.world.resources.get(Input).actionPressed(this._actions.pause)) this.show(OpenMenu.Pause);
        this._held.holdOnly(this.world, this._title.isOpen || this._pause.isOpen ? GAME_SYSTEMS : NO_SYSTEMS);
    }

    private start(): void {
        this._started = true;
        useGameSettings(this.world, this.world.resources.get(GameConfig), this.prefabOf("settingsMenu"));
        this._menuRoots.stream({}, ENTITIES_INCLUDING_DISABLED).consume(({entity}) => destroyWithDescendants(this.world, commandBufferOf(this.world), entity));
        this.show(this.world.resources.getOrCreate(MenuState).open);
    }

    private show(menu: OpenMenu): void {
        this._title.close();
        this._pause.close();
        if (menu === OpenMenu.Title) this._title.open(this.prefabOf("titleMenu"));
        if (menu === OpenMenu.Pause) this._pause.open(this.prefabOf("pauseMenu"));
        this.world.resources.getOrCreate(MenuState).open = menu;
    }

    private prefabOf(menu: "titleMenu" | "pauseMenu" | "settingsMenu"): PrefabAsset {
        return requirePrefab(this.world.resources.get(GameConfig)[menu], \`GameConfig.\${menu}\`, CONFIG_FILE);
    }

    private choose(action: MenuAction | undefined): void {
        switch (action) {
            case MenuAction.Play:
                this.show(OpenMenu.None);
                return;
            case MenuAction.Settings:
                this._settings.openOver(this.prefabOf("settingsMenu"));
                return;
            case MenuAction.Title:
                this.show(OpenMenu.Title);
                return;
            case MenuAction.Quit:
                quitWhereOffered(this.world);
                return;
            case MenuAction.Reset:
                resetGameSettings(this.world);
                return;
            case MenuAction.Back:
                this._settings.close();
                return;
        }
    }
}
`;

export function menusScriptText(): string {
    return MENUS_SCRIPT;
}
