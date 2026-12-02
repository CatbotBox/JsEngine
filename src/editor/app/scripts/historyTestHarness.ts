import {createSystems, EntityQuery, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {Platform} from "@jsengine/engine/platform";
import {Parent} from "@jsengine/engine/translation";
import {UI_INPUT_SYSTEMS, UI_LIST_SYSTEMS, UI_SCROLL_LAYOUT_SYSTEMS, UiListRow, UiText} from "@jsengine/engine/ui";
import historyRowPrefab from "../prefabs/historyRow.prefab.json";
import {loadAppPanel} from "./appPanelLoading";
import {AppUiTestWorld} from "./appUiTestWorld";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppHistory, EditorAppHistoryRowLabel} from "./historyComponents";
import {EditorAppHistorySystem} from "./historyPanel";
import {EditorAppHistoryRowFillSystem} from "./historyRowFill";

export interface ShownHistoryRow {
    readonly index: number;
    readonly label: string;
    readonly text: Readonly<UiText>;
    readonly row: Entity;
}

const HISTORY_PANEL_NAME = "historyPanel";
const LIST_NAME = "historyRows";
const ROW_PREFAB_PATH = "prefabs/historyRow.prefab.json";
const HISTORY_SCREEN_WIDTH = 40;
const HISTORY_SCREEN_HEIGHT = 12;

export class HistoryTestWorld extends AppUiTestWorld {
    public readonly project: EditorAppProject;
    public readonly list: Entity;

    public constructor(platform: Platform, sharedProjectOrNone?: EditorAppProject) {
        super(new World({platform}));
        const world = this.world;
        if (sharedProjectOrNone !== undefined) world.resources.insert(sharedProjectOrNone);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS, ...UI_LIST_SYSTEMS, EditorAppHistorySystem, EditorAppHistoryRowFillSystem]);
        const named = loadAppPanel(world, {
            panelName: HISTORY_PANEL_NAME,
            schemas: [EditorAppHistory, EditorAppHistoryRowLabel].map(ctor => ({kind: "component", ctor, name: ctor.name, fields: []})),
            list: {name: LIST_NAME, rowPrefabPath: ROW_PREFAB_PATH, rowPrefabDocument: historyRowPrefab},
            screenWidth: HISTORY_SCREEN_WIDTH,
            screenHeight: HISTORY_SCREEN_HEIGHT,
        });
        this.list = named.get(LIST_NAME)!;
        this.project = world.resources.getOrCreate(EditorAppProject);
    }

    public shownRows(): ShownHistoryRow[] {
        const entityManager = this.world.entityManager;
        const rows: {index: number, shown: ShownHistoryRow}[] = [];
        new EntityQuery(this.world, [EditorAppHistoryRowLabel, UiText, Parent]).stream({read: {text: UiText, parent: Parent}}).forEach(({text, parent}) => {
            const row = entityManager.getComponent<UiListRow>(parent.entity, UiListRow);
            if (row !== undefined && entityManager.isEnabled(parent.entity)) rows.push({index: row.index, shown: {index: row.index, label: text.text, text, row: parent.entity}});
        });
        return rows.sort((a, b) => a.index - b.index).map(entry => entry.shown);
    }

    public async clickRow(index: number): Promise<void> {
        const shown = this.shownRows().find(row => row.index === index);
        if (shown === undefined) throw new Error(`the History panel shows no row ${index}`);
        await this.click(shown.row);
    }

    public dispose(): void {
        this.project.dispose();
    }
}
