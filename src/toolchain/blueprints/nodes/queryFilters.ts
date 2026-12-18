import type {SceneJsonObject} from "../../../engine/scene/sceneDocument";
import {isNameList} from "../blueprintEntityFilters";
import type {EntityFilter, NodeSettings, NodeSetup} from "../blueprintNodeDefinition";
import type {BlueprintPin} from "../blueprintPins";

export const QUERIES_CATEGORY = "Queries";

const WITH_SETTING = "with";
const WITHOUT_SETTING = "without";
const INCLUDE_DISABLED_SETTING = "includeDisabled";
const ENABLED_COUNT = "enabledEntityCount";
const COUNT_INCLUDING_DISABLED = "entityCountIncludingDisabled";
const WITHOUT_TITLE = "Without";
const TITLE_SEPARATOR = " ";
const NAME_SEPARATOR = ", ";
const NO_NAMES = 0;

export const FILTER_SETTINGS: readonly string[] = [WITH_SETTING, WITHOUT_SETTING, INCLUDE_DISABLED_SETTING];

export function filteredPins(setup: NodeSetup, pins: readonly BlueprintPin[]): readonly BlueprintPin[] | undefined {
    return setup.entityFilter(WITH_SETTING, WITHOUT_SETTING, INCLUDE_DISABLED_SETTING) === undefined ? undefined : pins;
}

export function nodeFilter(settings: NodeSettings): EntityFilter {
    return settings.entityFilter(WITH_SETTING);
}

export function filterTitle(title: string): (values: SceneJsonObject) => string | undefined {
    return values => {
        const withNames = values[WITH_SETTING], withoutNames = values[WITHOUT_SETTING];
        if (!isNameList(withNames) || withNames.length === NO_NAMES) return undefined;
        const parts = [title, withNames.join(NAME_SEPARATOR)];
        if (isNameList(withoutNames) && withoutNames.length > NO_NAMES) parts.push(WITHOUT_TITLE, withoutNames.join(NAME_SEPARATOR));
        return parts.join(TITLE_SEPARATOR);
    };
}

export function countMethod(filter: EntityFilter): string {
    return filter.includeDisabled ? COUNT_INCLUDING_DISABLED : ENABLED_COUNT;
}
