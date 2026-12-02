import {Resource} from "../../core";
import type {Entity} from "../../core";
import type {DockSize} from "./dockGeometry";

export interface UiDockPanelSource {
    panelsDockOf(dock: Entity): boolean;
    contentOf(dock: Entity, panel: string): Entity;
    titleOf(dock: Entity, panel: string): string;
    minimumOf?(dock: Entity, panel: string): DockSize | undefined;
}

export class UiDockPanels extends Resource {
    private _sources: readonly UiDockPanelSource[] = [];

    public get sources(): readonly UiDockPanelSource[] {
        return this._sources;
    }

    public add(source: UiDockPanelSource): void {
        this._sources = [...this._sources, source];
    }

    public remove(source: UiDockPanelSource): void {
        this._sources = this._sources.filter(existing => existing !== source);
    }

    public sourceFor(dock: Entity): UiDockPanelSource | undefined {
        const sources = this._sources;
        for (let i = 0; i < sources.length; i++) {
            if (sources[i].panelsDockOf(dock)) return sources[i];
        }
        return undefined;
    }
}
