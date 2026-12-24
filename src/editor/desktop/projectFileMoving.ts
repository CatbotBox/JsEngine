import {mkdir, readFile, rename} from "fs/promises";
import {dirname, join} from "path";
import {errorText} from "../../engine/debugging/errorText";
import {UsesChangedError} from "../project/projectFileMoves";
import type {FileMove, PlannedUpdate} from "../project/projectFileMoves";
import {saveFile} from "./savedFiles";

export interface AbsoluteMove extends FileMove {
    readonly absoluteFrom: string;
    readonly absoluteTo: string;
}

interface UndoStep {
    readonly path: string;
    readonly undo: () => Promise<void>;
}

const RECURSIVE = {recursive: true} as const;

async function pathsNotPutBack(steps: readonly UndoStep[]): Promise<string[]> {
    const failed: string[] = [];
    for (const {path, undo} of [...steps].reverse()) await undo().catch(() => failed.push(path));
    return failed;
}

function consequenceText(notPutBack: readonly string[]): string {
    return notPutBack.length === 0 ? "nothing was renamed or moved" : `${notPutBack.join(", ")} could not be put back`;
}

async function updateFile(folder: string, {path, before, after}: PlannedUpdate): Promise<UndoStep> {
    const absolute = join(folder, path);
    if (!Buffer.from(before).equals(await readFile(absolute))) throw new UsesChangedError(path);
    await saveFile(absolute, after);
    return {path, undo: () => saveFile(absolute, before)};
}

async function moveOne({from, absoluteFrom, absoluteTo}: AbsoluteMove): Promise<UndoStep> {
    await mkdir(dirname(absoluteTo), RECURSIVE);
    await rename(absoluteFrom, absoluteTo);
    return {path: from, undo: () => rename(absoluteTo, absoluteFrom)};
}

export async function moveFiles(folder: string, moves: readonly AbsoluteMove[], updates: readonly PlannedUpdate[]): Promise<void> {
    const steps: UndoStep[] = [];
    let current = "";
    try {
        for (const update of updates) {
            current = update.path;
            steps.push(await updateFile(folder, update));
        }
        for (const move of moves) {
            current = move.from;
            steps.push(await moveOne(move));
        }
    } catch (error) {
        const notPutBack = await pathsNotPutBack(steps);
        if (error instanceof UsesChangedError && notPutBack.length === 0) throw error;
        throw new Error(`${current} could not be written, so ${consequenceText(notPutBack)}: ${errorText(error)}`);
    }
}
