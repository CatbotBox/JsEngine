import type {Entity} from "../../engine/core";
import {describeSchemaChange} from "../../engine/scene/schemaChanges";
import type {SceneLoadReport} from "../../engine/scene/sceneSerialization";
import type {EditorNoticeLevel} from "../page/editorSession";
import type {GameTarget} from "../project/editorSettings";
import {gameTargetLabelText} from "./gameTargets";

export interface ReloadNotice {
    readonly level: EditorNoticeLevel;
    readonly text: string;
}

export const RELOADED_SUMMARY = "Reloaded the game code";

export function entityRemapOf(before: readonly Entity[], after: readonly Entity[]): Map<Entity, Entity> {
    const remap = new Map<Entity, Entity>();
    const count = Math.min(before.length, after.length);
    for (let index = 0; index < count; index++) remap.set(before[index], after[index]);
    return remap;
}

function listed(names: readonly string[]): string {
    return names.join(", ");
}

export function switchedTargetSummary(gameTarget: GameTarget): string {
    return `Switched to ${gameTargetLabelText(gameTarget)}`;
}

export function reloadNotices(report: SceneLoadReport, entityCount: number, summary: string = RELOADED_SUMMARY): ReloadNotice[] {
    const notices: ReloadNotice[] = [{level: "info", text: `${summary} (${entityCount} entities carried over)`}];
    for (const change of report.changedSchemas) notices.push({level: "warn", text: describeSchemaChange(change)});
    for (const skipped of report.skippedComponentTypes) {
        notices.push({level: "warn", text: `${skipped.typeName} was dropped from ${skipped.entityCount} entities: it has no registered schema in the new code`});
    }
    for (const name of report.skippedResourceTypes) {
        notices.push({level: "warn", text: `Resource ${name} was reset: it has no registered schema in the new code`});
    }
    if (report.droppedComponents.length > 0) notices.push({level: "warn", text: `Dropped components: ${listed(report.droppedComponents)}`});
    if (report.danglingEntityRefs.length > 0) notices.push({level: "warn", text: `References to missing entities were cleared: ${listed(report.danglingEntityRefs)}`});
    return notices;
}
