import {errorText} from "../../engine/debugging/errorText";
import type {HostCommandReader} from "../../engine/hostCommands/hostCommandReader";
import {HOST_FILES_CHANNEL_NAME, HOST_FILES_OPCODES, HOST_FILES_REPLY_OPCODES, KEEP_STORAGE_FIELDS, PICK_FIELDS, SAVE_FIELDS} from "../../engine/hostFiles/hostFilesCommands";
import {hostCommandRouterOf} from "./hostCommandRouter";
import type {HostCommandAnswer, HostCommandReplier} from "./hostCommandRouter";
import type {PageHostFeature} from "./pageHostFeature";

const SAVED_FILE_TYPE = "application/octet-stream";
const ADDRESS_KEPT_MS = 60_000;

function pickedFileOrNone(page: Document, endings: string): Promise<File | undefined> {
    return new Promise(picked => {
        const input = page.createElement("input");
        input.type = "file";
        input.accept = endings;
        input.addEventListener("change", () => picked(input.files?.[0]));
        input.addEventListener("cancel", () => picked(undefined));
        input.click();
    });
}

async function pickAnswer(page: Document, request: number, endings: string): Promise<HostCommandAnswer> {
    const file = await pickedFileOrNone(page, endings);
    if (file === undefined) return {opcode: HOST_FILES_REPLY_OPCODES.nothingPicked, fields: [request]};
    return {opcode: HOST_FILES_REPLY_OPCODES.picked, fields: [request], textOrNone: file.name, bytesOrNone: await file.arrayBuffer()};
}

function saveAnswer(page: Document, request: number, name: string, bytes: ArrayBuffer): HostCommandAnswer {
    const address = URL.createObjectURL(new Blob([bytes], {type: SAVED_FILE_TYPE})), link = page.createElement("a");
    link.href = address;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(address), ADDRESS_KEPT_MS);
    return {opcode: HOST_FILES_REPLY_OPCODES.saved, fields: [request]};
}

async function storageAnswer(request: number): Promise<HostCommandAnswer> {
    const storage = (navigator as {readonly storage?: StorageManager}).storage;
    const kept = await storage?.persist?.() === true;
    return {opcode: HOST_FILES_REPLY_OPCODES.storageAnswer, fields: [request, Number(kept)]};
}

function textIn(reader: HostCommandReader, field: number): string {
    return new TextDecoder().decode(reader.payload(field));
}

async function answerOf(page: Document, reader: HostCommandReader): Promise<HostCommandAnswer | undefined> {
    switch (reader.opcode) {
        case HOST_FILES_OPCODES.pick:
            return await pickAnswer(page, reader.field(PICK_FIELDS.request), textIn(reader, PICK_FIELDS.endings));
        case HOST_FILES_OPCODES.save:
            return saveAnswer(page, reader.field(SAVE_FIELDS.request), textIn(reader, SAVE_FIELDS.name), reader.payload(SAVE_FIELDS.bytes));
        case HOST_FILES_OPCODES.keepStorage:
            return await storageAnswer(reader.field(KEEP_STORAGE_FIELDS.request));
        default:
            return undefined;
    }
}

function answer(page: Document, reader: HostCommandReader, reply: HostCommandReplier): void {
    const request = reader.field(PICK_FIELDS.request);
    answerOf(page, reader).then(answered => {
        if (answered !== undefined) reply(answered);
    }, error => reply({opcode: HOST_FILES_REPLY_OPCODES.failed, fields: [request], textOrNone: errorText(error)}));
}

export const HOST_FILES_PAGE_FEATURE: PageHostFeature = {
    install: ({container, page}) => hostCommandRouterOf(page).handle(HOST_FILES_CHANNEL_NAME, reader => answer(container.ownerDocument, reader, each => page.replyToHostCommands({...each, channel: HOST_FILES_CHANNEL_NAME}))),
};
