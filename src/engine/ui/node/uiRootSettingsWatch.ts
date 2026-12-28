import {EntityQuery} from "../../core";
import type {Component, ComponentCtor} from "../../core";
import type {WorldSource} from "../../core/worldSource";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiBlocksGameInput} from "../input/uiBlocksGameInput";
import {UiScale} from "./uiScale";
import {UiSortOrder} from "./uiSortOrder";
import {UiWholeScreen} from "./uiWholeScreen";

const INCLUDE_DISABLED = true;
const NEVER_COUNTED = -1;

const ROOT_SETTING_TYPES: readonly ComponentCtor<Component>[] = [UiScale, UiSortOrder, UiBlocksGameInput, UiWholeScreen];

class RootSettingCarriers {
    private readonly _query: EntityQuery<readonly ComponentCtor<Component>[]>;
    private readonly _watched: Readonly<Record<string, ComponentCtor<Component>>>;
    private _count = NEVER_COUNTED;

    public constructor(source: WorldSource, setting: ComponentCtor<Component>) {
        this._query = new EntityQuery(source, [setting]);
        this._watched = {setting, parent: Parent, children: Children};
    }

    public changedSince(stamp: number): boolean {
        if (this._query.entityCountIncludingDisabled() !== this._count) return true;
        return this._query.stream({optional: this._watched}, {filterLastUpdated: stamp, includeDisabled: INCLUDE_DISABLED}).hasAny();
    }

    public record(): void {
        this._count = this._query.entityCountIncludingDisabled();
    }
}

export class UiRootSettingsWatch {
    private readonly _carriers: readonly RootSettingCarriers[];

    public constructor(source: WorldSource) {
        this._carriers = ROOT_SETTING_TYPES.map(setting => new RootSettingCarriers(source, setting));
    }

    public changedSince(stamp: number): boolean {
        return this._carriers.some(carriers => carriers.changedSince(stamp));
    }

    public record(): void {
        for (const carriers of this._carriers) carriers.record();
    }
}
