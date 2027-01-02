import {ProjectOrigin, StorageTrouble} from "../project/projectLibraryApi";
import type {LibraryProject, LibraryStorage} from "../project/projectLibraryApi";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const BYTES_PER_MEGABYTE = 1_000_000;

export const KEPT_HERE_ONLY = "Your projects are kept in this browser only. Nobody else can see them, and clearing the browser's data deletes them. Export the ones you want to be sure of.";
export const MAY_BE_CLEARED = "The browser may also clear them by itself when it needs space or you don't come back for a while.";
export const STORAGE_REFUSED = "This browser does not let the editor keep anything, for example in a private window. Your work is gone when you close or reload this page: export it before you leave.";
export const STORAGE_FULL_NOW = "The browser's storage is full, so new changes cannot be kept. Export or delete a project, or free space on this computer.";
export const DRAWN_WITHOUT_WEBGPU = "This browser offers no WebGPU here, so the editor and your games are drawn without the graphics card. That works, but 3D games run slower.";
export const RUN_CODE_TITLE = "Run this project's code?";
export const RUN_CODE_QUESTION = "This project contains code from someone else. It can't see your other projects or files. Run it?";
export const RUN_CODE_TEXT = "Run It";
export const LOOK_ONLY_TEXT = "Look Without Running";
export const LOOKING_ONLY_NOTICE = "You see the scenes without running the project's code. Parts that only its code can show are missing, and nothing can be changed. File > Run This Project's Code… runs it.";

function counted(count: number, unit: string): string {
    return count === 1 ? `1 ${unit} ago` : `${count} ${unit}s ago`;
}

export function agoText(elapsedMs: number): string {
    if (elapsedMs < MINUTE_MS) return "just now";
    if (elapsedMs < HOUR_MS) return counted(Math.floor(elapsedMs / MINUTE_MS), "minute");
    if (elapsedMs < DAY_MS) return counted(Math.floor(elapsedMs / HOUR_MS), "hour");
    return counted(Math.floor(elapsedMs / DAY_MS), "day");
}

export function libraryProjectText({changedAtMs, exportedAtMsOrNull, origin}: LibraryProject, nowMs: number): string {
    const exported = exportedAtMsOrNull === null ? "never exported" : `exported ${agoText(nowMs - exportedAtMsOrNull)}${changedAtMs > exportedAtMsOrNull ? ", changed since" : ""}`;
    return `changed ${agoText(nowMs - changedAtMs)}, ${exported}${origin === ProjectOrigin.SomebodyElse ? ", imported" : ""}`;
}

export function storageTexts({trouble, keptByBrowser, usedBytes, offeredBytes}: LibraryStorage): {readonly note: string, readonly warningOrNone: string | undefined} {
    const note = keptByBrowser ? KEPT_HERE_ONLY : `${KEPT_HERE_ONLY} ${MAY_BE_CLEARED}`;
    switch (trouble) {
        case StorageTrouble.None:
            return {note, warningOrNone: undefined};
        case StorageTrouble.Refused:
            return {note: "", warningOrNone: STORAGE_REFUSED};
        case StorageTrouble.Full:
            return {note, warningOrNone: STORAGE_FULL_NOW};
        case StorageTrouble.NearlyFull:
            return {note, warningOrNone: `The browser's storage is nearly full: about ${Math.max(0, Math.round((offeredBytes - usedBytes) / BYTES_PER_MEGABYTE))} MB are left. Export and delete projects you don't need here.`};
    }
}
export const BROKEN_CODE_NOTICE = "The project's code does not build, so the project opened without it and its scenes can only be looked at. Correct the code in the Code panel and save it; the whole project then opens by itself.";
