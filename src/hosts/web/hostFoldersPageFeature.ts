import {errorText} from "../../engine/debugging/errorText";
import type {HostCommandReader} from "../../engine/hostCommands/hostCommandReader";
import {ALLOW_FIELDS, HOST_FOLDERS_CHANNEL_NAME, HOST_FOLDERS_OPCODES, HOST_FOLDERS_REPLY_OPCODES} from "../../engine/hostFolders/hostFoldersCommands";
import {READ_AND_WRITE} from "./folders/folderHandles";
import type {FolderAccessMode, FolderHandle} from "./folders/folderHandles";
import {announcePageFocus} from "./folders/folderWatch";
import {BrowserKeptFolders} from "./folders/keptFolders";
import type {KeptFolders} from "./folders/keptFolders";
import {hostCommandRouterOf} from "./hostCommandRouter";
import type {HostCommandAnswer} from "./hostCommandRouter";
import type {PageHostFeature} from "./pageHostFeature";

export type FolderPicker = (options: FolderAccessMode & {readonly id: string}) => Promise<FolderHandle>;

export interface FolderQuestionPlace {
    readonly pickerOrNone: FolderPicker | undefined;
    readonly kept: KeptFolders;
}

const PICKER_ID = "jsengine-folder";
const CANCELLED = "AbortError";
const REQUEST_FIELD = 0;

async function pickedOrNone(pick: FolderPicker): Promise<FolderHandle | undefined> {
    try {
        return await pick({...READ_AND_WRITE, id: PICKER_ID});
    } catch (error) {
        if ((error as {readonly name?: string}).name === CANCELLED) return undefined;
        throw error;
    }
}

async function pickAnswer(request: number, {pickerOrNone, kept}: FolderQuestionPlace): Promise<HostCommandAnswer> {
    if (pickerOrNone === undefined) throw new Error("this browser cannot open folders");
    const folder = await pickedOrNone(pickerOrNone);
    if (folder === undefined) return {opcode: HOST_FOLDERS_REPLY_OPCODES.nothingPicked, fields: [request]};
    return {opcode: HOST_FOLDERS_REPLY_OPCODES.picked, fields: [request, await kept.keep(folder)], textOrNone: folder.name};
}

async function isAllowed(folder: FolderHandle): Promise<boolean> {
    return await folder.queryPermission(READ_AND_WRITE) === "granted" || await folder.requestPermission(READ_AND_WRITE) === "granted";
}

async function allowAnswer(request: number, folderId: number, {kept}: FolderQuestionPlace): Promise<HostCommandAnswer> {
    const folder = await kept.folderOrNone(folderId);
    if (folder === undefined) throw new Error("this browser does not remember the folder any more; open it again");
    return {opcode: HOST_FOLDERS_REPLY_OPCODES.allowAnswer, fields: [request, Number(await isAllowed(folder))]};
}

export async function folderAnswer(reader: Pick<HostCommandReader, "opcode" | "field">, place: FolderQuestionPlace): Promise<HostCommandAnswer | undefined> {
    const request = reader.field(REQUEST_FIELD);
    try {
        switch (reader.opcode) {
            case HOST_FOLDERS_OPCODES.offered:
                return {opcode: HOST_FOLDERS_REPLY_OPCODES.offeredAnswer, fields: [request, Number(place.pickerOrNone !== undefined)]};
            case HOST_FOLDERS_OPCODES.pick:
                return await pickAnswer(request, place);
            case HOST_FOLDERS_OPCODES.allow:
                return await allowAnswer(request, reader.field(ALLOW_FIELDS.folder), place);
            default:
                return undefined;
        }
    } catch (error) {
        return {opcode: HOST_FOLDERS_REPLY_OPCODES.failed, fields: [request], textOrNone: errorText(error)};
    }
}

function pickerOf(page: Window): FolderPicker | undefined {
    return (page as {readonly showDirectoryPicker?: FolderPicker}).showDirectoryPicker?.bind(page);
}

export const HOST_FOLDERS_PAGE_FEATURE: PageHostFeature = {
    install: ({container, page}) => {
        const window = container.ownerDocument.defaultView!, kept = new BrowserKeptFolders(window.indexedDB), stopAnnouncing = announcePageFocus(window);
        const stopAnswering = hostCommandRouterOf(page).handle(HOST_FOLDERS_CHANNEL_NAME, reader => void folderAnswer(reader, {pickerOrNone: pickerOf(window), kept}).then(answered => {
            if (answered !== undefined) page.replyToHostCommands({...answered, channel: HOST_FOLDERS_CHANNEL_NAME});
        }));
        return () => {
            stopAnswering();
            stopAnnouncing();
        };
    },
};
