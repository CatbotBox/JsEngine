import type {HostCommandReply} from "./hostCommandReply";
import type {HostCommands} from "./hostCommands";

interface Waiting {
    answer(reply: HostCommandReply): void;
    fail(error: Error): void;
}

export interface HostQuestionsOptions {
    readonly channelName: string;
    readonly failedOpcode: number;
    readonly notOfferedProblem: string;
}

const FIRST_REQUEST = 1;
const REQUEST_FIELD = 0;
const UNEXPLAINED_PROBLEM = "the host did not say why";
const NO_FIELDS: readonly number[] = [];

function staysAsleep(): void {
}

export class HostQuestions {
    private readonly waiting = new Map<number, Waiting>();
    private nextRequest = FIRST_REQUEST;
    private commands: HostCommands | undefined;
    private channel = 0;
    private wake: () => void = staysAsleep;

    public constructor(private readonly options: HostQuestionsOptions) {
    }

    public get offered(): boolean {
        return this.commands?.player !== undefined;
    }

    public useHostCommands(commands: HostCommands, wake: () => void): void {
        this.wake = wake;
        if (commands === this.commands) return;
        this.commands = commands;
        this.channel = commands.channel(this.options.channelName);
        commands.onReply(this.options.channelName, reply => this.receive(reply));
    }

    public ask(opcode: number, payloads: readonly Uint8Array[], fields: readonly number[] = NO_FIELDS): Promise<HostCommandReply> {
        const commands = this.commands;
        if (commands === undefined || !this.offered) return Promise.reject(new Error(this.options.notOfferedProblem));
        const request = this.nextRequest++;
        commands.beginRecord(this.channel, opcode);
        commands.pushField(request);
        for (const field of fields) commands.pushField(field);
        for (const payload of payloads) commands.pushPayload(payload.slice().buffer);
        this.wake();
        return new Promise((answer, fail) => this.waiting.set(request, {answer, fail}));
    }

    private receive(reply: HostCommandReply): void {
        const request = reply.fields[REQUEST_FIELD], waiting = this.waiting.get(request);
        if (waiting === undefined) return;
        this.waiting.delete(request);
        if (reply.opcode === this.options.failedOpcode) waiting.fail(new Error(reply.textOrNone ?? UNEXPLAINED_PROBLEM));
        else waiting.answer(reply);
    }
}
