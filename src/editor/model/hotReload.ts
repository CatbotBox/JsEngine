import {describeSchemaChange} from "../../engine/scene/schemaChanges";
import type {SceneLoadReport} from "../../engine/scene/sceneReports";
import type {ExportSnapshotResult, ImportSnapshotRequest, ImportSnapshotResult} from "../editorProtocol";
import {EditorRequestTimeoutError} from "./editorClient";
import type {EditorClient} from "./editorClient";
import type {EditorNoticeLevel, EntityRemap} from "./editorSession";
import {entityRemapOf, recordIdsOfRecords} from "./snapshotEntityPairing";

export const RELOAD_WORKER_START_TIMEOUT_MS = 120_000;
export const UNCHANGED_SCENE_TIMEOUT_MS = 60_000;
const SETTLED_CHANGES_MS = 100;
const RELOADING_SUMMARY = "Reloading the game code...";
const RELOADED_SUMMARY = "Reloaded the game code";
const RELOAD_FAILED_SUMMARY = "Hot reload failed";

const REBUILT_GAME = "The rebuilt game";
const FIRST_ROUND = 0;

export interface ReloadTexts {
    readonly starting: string;
    readonly done: string;
    readonly failed: string;
}

export const HOT_RELOAD_TEXTS: ReloadTexts = {starting: RELOADING_SUMMARY, done: RELOADED_SUMMARY, failed: `${RELOAD_FAILED_SUMMARY}, the previous game code keeps running`};
export const GRAPHICS_RESTART_TEXTS: ReloadTexts = {
    starting: "Starting the game's views again...",
    done: "The game's views are back",
    failed: "The game's views could not start again and show no new pictures; changes can still be saved",
};

export class PreviousGameSilentError extends Error {
}

export interface ReloadNotice {
    readonly level: EditorNoticeLevel;
    readonly text: string;
}

export interface ReloadableSession {
    readonly client: EditorClient;

    dispose(): void;
}

export interface ReloadedSession<Session> {
    readonly session: Session;
    readonly remap: EntityRemap;
    readonly imported: ImportSnapshotResult;
}

function listed(names: readonly string[]): string {
    return names.join(", ");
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

export function importSnapshotRequest(exported: ExportSnapshotResult): ImportSnapshotRequest {
    return {
        op: "importSnapshot",
        documentText: exported.documentText,
        editSnapshotText: exported.editSnapshotText,
        editSnapshotRecords: exported.editSnapshotRecords,
        mode: exported.mode,
        gameplayTicks: exported.gameplayTicks,
        inCoopSession: exported.inCoopSession,
        recordIds: recordIdsOfRecords(exported.records),
        nextRecordIds: exported.nextRecordIds,
        editSnapshotRecordIds: exported.editSnapshotRecordIds,
    };
}

function startedWithin<Session extends ReloadableSession>(starting: Promise<Session>, timeoutMs: number): Promise<Session> {
    return new Promise<Session>((resolve, reject) => {
        let timedOut = false;
        const timer = setTimeout(() => {
            timedOut = true;
            reject(new Error(`${REBUILT_GAME} did not finish within ${timeoutMs} ms`));
        }, timeoutMs);
        starting.then(session => {
            clearTimeout(timer);
            if (timedOut) session.dispose();
            else resolve(session);
        }, error => {
            clearTimeout(timer);
            reject(error);
        });
    });
}

async function exportedFrom(previous: EditorClient): Promise<ExportSnapshotResult> {
    try {
        return await previous.request({op: "exportSnapshot"});
    } catch (error) {
        throw error instanceof EditorRequestTimeoutError ? new PreviousGameSilentError(error.message) : error;
    }
}

async function changesSettled(client: EditorClient, deadline: number): Promise<void> {
    let seen: number;
    do {
        seen = client.changesRequested;
        await new Promise(resolve => setTimeout(resolve, SETTLED_CHANGES_MS));
    } while (client.changesRequested !== seen && performance.now() < deadline);
}

export interface ReloadOptions {
    readonly prepare?: () => Promise<void>;
    readonly startTimeoutMs?: number;
    readonly unchangedTimeoutMs?: number;
}

export async function reloadIntoSession<Session extends ReloadableSession>(
    previous: EditorClient,
    startNext: () => Promise<Session>,
    {prepare, startTimeoutMs = RELOAD_WORKER_START_TIMEOUT_MS, unchangedTimeoutMs = UNCHANGED_SCENE_TIMEOUT_MS}: ReloadOptions = {},
): Promise<ReloadedSession<Session>> {
    const next = await startedWithin(startNext(), startTimeoutMs);
    try {
        const deadline = performance.now() + unchangedTimeoutMs;
        for (let round = FIRST_ROUND; ; round++) {
            const changes = previous.changesRequested;
            const exported = await exportedFrom(previous);
            const imported = await next.client.request(importSnapshotRequest(exported));
            if (round === FIRST_ROUND) await prepare?.();
            if (previous.changesRequested === changes) return {session: next, remap: entityRemapOf(exported, imported), imported};
            if (performance.now() > deadline) throw new Error(`the scene kept changing for ${unchangedTimeoutMs} ms`);
            await changesSettled(previous, deadline);
        }
    } catch (error) {
        next.dispose();
        throw error;
    }
}
