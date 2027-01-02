import {Resource} from "../core/resource";
import type {World} from "../core/world";
import {HostCommands} from "../hostCommands/hostCommands";
import {HostQuestions} from "../hostCommands/hostQuestions";
import {ALLOW_ANSWER_FIELDS, HOST_FOLDERS_CHANNEL_NAME, HOST_FOLDERS_OPCODES, HOST_FOLDERS_REPLY_OPCODES, OFFERED_ANSWER_FIELDS, PICKED_FIELDS} from "./hostFoldersCommands";

export interface PickedFolder {
    readonly id: number;
    readonly name: string;
}

export const NO_HOST_FOLDERS = "this host cannot open folders";

const UNNAMED_FOLDER = "folder";

export class HostFolders extends Resource {
    private readonly questions = new HostQuestions({channelName: HOST_FOLDERS_CHANNEL_NAME, failedOpcode: HOST_FOLDERS_REPLY_OPCODES.failed, notOfferedProblem: NO_HOST_FOLDERS});

    public useHostCommands(commands: HostCommands, wake: () => void): void {
        this.questions.useHostCommands(commands, wake);
    }

    public async offered(): Promise<boolean> {
        return this.questions.offered && (await this.questions.ask(HOST_FOLDERS_OPCODES.offered, [])).fields[OFFERED_ANSWER_FIELDS.offered] === Number(true);
    }

    public async pick(): Promise<PickedFolder | undefined> {
        const reply = await this.questions.ask(HOST_FOLDERS_OPCODES.pick, []);
        return reply.opcode === HOST_FOLDERS_REPLY_OPCODES.picked ? {id: reply.fields[PICKED_FIELDS.folder], name: reply.textOrNone ?? UNNAMED_FOLDER} : undefined;
    }

    public async allow(folderId: number): Promise<boolean> {
        return (await this.questions.ask(HOST_FOLDERS_OPCODES.allow, [], [folderId])).fields[ALLOW_ANSWER_FIELDS.allowed] === Number(true);
    }
}

export function hostFoldersOf(world: World): HostFolders {
    const folders = world.resources.getOrCreate(HostFolders);
    folders.useHostCommands(world.resources.getOrCreate(HostCommands), () => world.wake());
    return folders;
}
