import {Resource} from "../../core";
import type {Entity} from "../../core";
import type {TextColor} from "../../rendering/textColor";
import type {UiTreeRowBadge} from "./uiTreeRowBadge";
import type {UiTreeKey} from "./uiTreeView";

export interface UiTreeSource {
    sourcesTreeOf(view: Entity): boolean;
    versionOf(view: Entity): number;
    rootsOf(view: Entity): readonly UiTreeKey[];
    childrenOf(view: Entity, key: UiTreeKey): readonly UiTreeKey[];
    labelOf(view: Entity, key: UiTreeKey): string;
    matches?(view: Entity, key: UiTreeKey, search: string): boolean;
    badgeOf?(view: Entity, key: UiTreeKey): UiTreeRowBadge | undefined;
    foregroundOf?(view: Entity, key: UiTreeKey): TextColor;
}

export class UiTreeSources extends Resource {
    private _sources: readonly UiTreeSource[] = [];

    public get sources(): readonly UiTreeSource[] {
        return this._sources;
    }

    public add(source: UiTreeSource): void {
        this._sources = [...this._sources, source];
    }

    public remove(source: UiTreeSource): void {
        this._sources = this._sources.filter(existing => existing !== source);
    }

    public sourceFor(view: Entity): UiTreeSource | undefined {
        const sources = this._sources;
        for (let i = 0; i < sources.length; i++) {
            if (sources[i].sourcesTreeOf(view)) return sources[i];
        }
        return undefined;
    }
}
