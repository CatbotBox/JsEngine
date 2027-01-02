import {Resource} from "../core/resource";
import type {World} from "../core/world";
import {HostCommands} from "../hostCommands/hostCommands";
import type {HostCommandReply} from "../hostCommands/hostCommandReply";
import {HOST_FILES_CHANNEL_NAME, HOST_FILES_OPCODES, HOST_FILES_REPLY_OPCODES, STORAGE_ANSWER_FIELDS} from "./hostFilesCommands";

export interface PickedFile {
    readonly name: string;
    readonly bytes: Uint8Array;
}

interface Waiting {
    answer(reply: HostCommandReply): void;
    fail(error: Error): void;
}

export const NO_HOST_FILES = "this host cannot open or save files for a game";

const FIRST_REQUEST = 1;
const REQUEST_FIELD = 0;
const ENDING_SEPARATOR = ",";
const UNNAMED_FILE = "file";
const UNEXPLAINED_PROBLEM = "the host did not say why";
const NO_BYTES = new ArrayBuffer(0);

function staysAsleep(): void {
}

export class HostFiles extends Resource {
    private readonly waiting = new Map<number, Waiting>();
    private nextRequest = FIRST_REQUEST;
    private commands: HostCommands | undefined;
    private channel = 0;
    private wake: () => void = staysAsleep;

    public get offered(): boolean {
        return this.commands?.player !== undefined;
    }

    public useHostCommands(commands: HostCommands, wake: () => void): void {
        this.wake = wake;
        if (commands === this.commands) return;
        this.commands = commands;
        this.channel = commands.channel(HOST_FILES_CHANNEL_NAME);
        commands.onReply(HOST_FILES_CHANNEL_NAME, reply => this.receive(reply));
    }

    public async pick(endings: readonly string[]): Promise<PickedFile | undefined> {
        const reply = await this.ask(HOST_FILES_OPCODES.pick, [new TextEncoder().encode(endings.join(ENDING_SEPARATOR))]);
        if (reply.opcode !== HOST_FILES_REPLY_OPCODES.picked) return undefined;
        return {name: reply.textOrNone ?? UNNAMED_FILE, bytes: new Uint8Array(reply.bytesOrNone instanceof ArrayBuffer ? reply.bytesOrNone : NO_BYTES)};
    }

    public async save(name: string, bytes: Uint8Array): Promise<void> {
        await this.ask(HOST_FILES_OPCODES.save, [new TextEncoder().encode(name), bytes]);
    }

    public async keepStorage(): Promise<boolean> {
        return (await this.ask(HOST_FILES_OPCODES.keepStorage, [])).fields[STORAGE_ANSWER_FIELDS.kept] === Number(true);
    }

    private ask(opcode: number, payloads: readonly Uint8Array[]): Promise<HostCommandReply> {
        const commands = this.commands;
        if (commands === undefined || !this.offered) return Promise.reject(new Error(NO_HOST_FILES));
        const request = this.nextRequest++;
        commands.beginRecord(this.channel, opcode);
        commands.pushField(request);
        for (const payload of payloads) commands.pushPayload(payload.slice().buffer);
        this.wake();
        return new Promise((answer, fail) => this.waiting.set(request, {answer, fail}));
    }

    private receive(reply: HostCommandReply): void {
        const request = reply.fields[REQUEST_FIELD], waiting = this.waiting.get(request);
        if (waiting === undefined) return;
        this.waiting.delete(request);
        if (reply.opcode === HOST_FILES_REPLY_OPCODES.failed) waiting.fail(new Error(reply.textOrNone ?? UNEXPLAINED_PROBLEM));
        else waiting.answer(reply);
    }
}

export function hostFilesOf(world: World): HostFiles {
    const files = world.resources.getOrCreate(HostFiles);
    files.useHostCommands(world.resources.getOrCreate(HostCommands), () => world.wake());
    return files;
}
