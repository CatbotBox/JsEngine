import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {HostedProjects} from "@jsengine/engine/hostedWorlds";
import {scrollIntoView, UiRect} from "@jsengine/engine/ui";
import {drawsShapes, readerMetricsOf} from "../look/readerMetrics";
import {textWidthOf} from "../look/textWidth";
import {UiNodes} from "../look/uiNodes";
import {ReaderSystem} from "../shell/readerSystem";
import {ReaderPanelSystem} from "./panelSystem";
import {stageOf} from "./stage";
import type {Stage} from "./stage";
import type {StagePanel} from "./stagePanel";
import {WorldListNodes} from "./worldListNodes";
import {worldRowsOf} from "./worldRows";
import type {LookedWorld} from "./worldLook";

const MS_BETWEEN_REFRESHES = 200;
const NEVER_SHOWN = -1;

interface ShownList {
    readonly panel: StagePanel;
    readonly nodes: WorldListNodes;
    version: number;
    sinceRefreshMs: number;
}

export class ReaderWorldListSystem extends ReaderSystem {
    private _shown: ShownList | undefined;
    private _sought: Entity | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderPanelSystem];
    }

    onUpdate(): void {
        const stage = stageOf(this.world), panel = stage.slot?.panel;
        if (panel === undefined || this.world.resources.tryGet(HostedProjects) === undefined) return;
        const list = this._shown?.panel === panel ? this._shown : this._shown = {panel, nodes: this.createNodes(panel), version: NEVER_SHOWN, sinceRefreshMs: 0};
        if (this._sought !== undefined && this.entityManager.exists(this._sought)) scrollIntoView(this.world, this._sought);
        this._sought = undefined;
        const {look, lookedWorld} = stage, isOpen = look.isUnfolded || panel.measures.room.isBesideText;
        list.nodes.show(isOpen, look.showsPage);
        list.sinceRefreshMs += this.world.time.deltaTimeMs;
        const isStale = look.version !== list.version || list.sinceRefreshMs >= MS_BETWEEN_REFRESHES && this.isInSight(panel.list);
        if (isOpen && isStale && lookedWorld !== undefined) this.refresh(stage, list, lookedWorld);
    }

    private refresh({look}: Stage, list: ShownList, lookedWorld: LookedWorld): void {
        const rows = worldRowsOf(lookedWorld, look);
        list.nodes.showRows(rows);
        list.sinceRefreshMs = 0;
        list.version = look.version;
        const {sought} = look;
        look.sought = undefined;
        if (sought !== undefined && list.panel.measures.room.isBesideText) this._sought = list.nodes.rowAt(rows.findIndex(({kind, subject}) => kind === "component" && subject === sought));
    }

    private isInSight(entity: Entity): boolean {
        const rect = this.entityManager.getComponent<UiRect>(entity, UiRect);
        return rect !== undefined && Math.min(rect.y + rect.height, rect.clipBottom) > Math.max(rect.y, rect.clipTop);
    }

    private createNodes({list, listColumns, measures: {buttonRows, room}}: StagePanel): WorldListNodes {
        const {world} = this, metrics = readerMetricsOf(world), nodes = new UiNodes(this.entityManager, metrics, drawsShapes(world));
        return new WorldListNodes({world, nodes, metrics, widthOf: textWidthOf(world), place: list, columns: listColumns, buttonRows, canFold: !room.isBesideText});
    }
}
