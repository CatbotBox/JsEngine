import {Resource} from "../core/resource";
import type {World} from "../core/world";
import {HostCommands} from "../hostCommands/hostCommands";
import {HostQuestions} from "../hostCommands/hostQuestions";
import {HOST_FILES_CHANNEL_NAME, HOST_FILES_OPCODES, HOST_FILES_REPLY_OPCODES, STORAGE_ANSWER_FIELDS} from "./hostFilesCommands";

export interface PickedFile {
    readonly name: string;
    readonly bytes: Uint8Array;
}

export const NO_HOST_FILES = "this host cannot open or save files for a game";

const ENDING_SEPARATOR = ",";
const UNNAMED_FILE = "file";
const NO_BYTES = new ArrayBuffer(0);

export class HostFiles extends Resource {
    private readonly questions = new HostQuestions({channelName: HOST_FILES_CHANNEL_NAME, failedOpcode: HOST_FILES_REPLY_OPCODES.failed, notOfferedProblem: NO_HOST_FILES});

    public get offered(): boolean {
        return this.questions.offered;
    }

    public useHostCommands(commands: HostCommands, wake: () => void): void {
        this.questions.useHostCommands(commands, wake);
    }

    public async pick(endings: readonly string[]): Promise<PickedFile | undefined> {
        const reply = await this.questions.ask(HOST_FILES_OPCODES.pick, [new TextEncoder().encode(endings.join(ENDING_SEPARATOR))]);
        if (reply.opcode !== HOST_FILES_REPLY_OPCODES.picked) return undefined;
        return {name: reply.textOrNone ?? UNNAMED_FILE, bytes: new Uint8Array(reply.bytesOrNone instanceof ArrayBuffer ? reply.bytesOrNone : NO_BYTES)};
    }

    public async save(name: string, bytes: Uint8Array): Promise<void> {
        await this.questions.ask(HOST_FILES_OPCODES.save, [new TextEncoder().encode(name), bytes]);
    }

    public async keepStorage(): Promise<boolean> {
        return (await this.questions.ask(HOST_FILES_OPCODES.keepStorage, [])).fields[STORAGE_ANSWER_FIELDS.kept] === Number(true);
    }
}

export function hostFilesOf(world: World): HostFiles {
    const files = world.resources.getOrCreate(HostFiles);
    files.useHostCommands(world.resources.getOrCreate(HostCommands), () => world.wake());
    return files;
}
