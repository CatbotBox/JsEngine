import type {World} from "../../engine/core";
import type {EditorNoticeEvent} from "../editorProtocol";
import type {SyncedPrefabInstance} from "./prefabEditing";

const LISTED_SEPARATOR = ", ";
const UNNAMED = "Entity";
const LOST_SEPARATOR = " and ";

function quoted(nameOrNone: string | undefined): string {
    return `"${nameOrNone ?? UNNAMED}"`;
}

export function syncNotices(world: World, sourcePath: string, {root, dropped, movedBack, ownOrderLost}: SyncedPrefabInstance): EditorNoticeEvent[] {
    const instance = quoted(world.entityManager.nameOf(root));
    const removed = dropped.map(({entityName, overrides, addedChildNames}): EditorNoticeEvent => {
        const lost = [
            ...overrides.length === 0 ? [] : [`overrides (${overrides.join(LISTED_SEPARATOR)})`],
            ...addedChildNames.length === 0 ? [] : [`added children (${addedChildNames.map(quoted).join(LISTED_SEPARATOR)})`],
        ];
        return {kind: "notice", level: "warn", text: `${quoted(entityName)} was removed from ${instance}, as ${sourcePath} no longer has it, along with its ${lost.join(LOST_SEPARATOR)}`};
    });
    const returned = movedBack.map((name): EditorNoticeEvent => ({
        kind: "notice",
        level: "warn",
        text: `${quoted(name)} in ${instance} is back under its parent in ${sourcePath}, as it can no longer be where it was moved to`,
    }));
    const reordered: EditorNoticeEvent[] = ownOrderLost ? [{kind: "notice", level: "info", text: `The children of ${instance} are back in the order of ${sourcePath}`}] : [];
    return [...removed, ...returned, ...reordered];
}

export function missingPrefabIdsNotice(sceneName: string, instanceNames: readonly (string | undefined)[]): EditorNoticeEvent {
    const instances = instanceNames.map(quoted).join(LISTED_SEPARATOR);
    return {kind: "notice", level: "warn", text: `Prefab instances in ${sceneName} without prefab ids do not follow their prefabs: ${instances}. Revert them to their prefab or place them again.`};
}
