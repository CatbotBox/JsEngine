const RUNNING_SYSTEM_MESSAGE_TYPE = "jsengine-editor-running-system";
const RUNNING_SYSTEM_SLOTS = 1;
const RUNNING_SLOT = 0;
const NO_SYSTEM = 0;
const FIRST_SYSTEM = 1;
const MAX_SYSTEM_NAMES = 10_000;

interface RunningSystemMessage {
    readonly type: typeof RUNNING_SYSTEM_MESSAGE_TYPE;
    readonly memory: SharedArrayBuffer;
    readonly name: string;
}

export type RunningSystemPost = (message: unknown) => void;

function sharedSlots(memory: SharedArrayBuffer): Int32Array {
    return new Int32Array(memory, 0, RUNNING_SYSTEM_SLOTS);
}

function isSlotMemory(memory: unknown): memory is SharedArrayBuffer {
    return typeof SharedArrayBuffer !== "undefined" && memory instanceof SharedArrayBuffer && memory.byteLength === RUNNING_SYSTEM_SLOTS * Int32Array.BYTES_PER_ELEMENT;
}

export class RunningSystemWriter<Key> {
    private readonly slots: Int32Array;
    private readonly numbers = new Map<Key, number>();

    public constructor(private readonly memory: SharedArrayBuffer, private readonly post: RunningSystemPost) {
        this.slots = sharedSlots(memory);
    }

    public running(key: Key, nameOf: (key: Key) => string): void {
        let number = this.numbers.get(key);
        if (number === undefined) {
            number = FIRST_SYSTEM + this.numbers.size;
            this.numbers.set(key, number);
            const message: RunningSystemMessage = {type: RUNNING_SYSTEM_MESSAGE_TYPE, memory: this.memory, name: nameOf(key)};
            this.post(message);
        }
        Atomics.store(this.slots, RUNNING_SLOT, number);
    }

    public noneRunning(): void {
        Atomics.store(this.slots, RUNNING_SLOT, NO_SYSTEM);
    }
}

export function runningSystemMemory(): SharedArrayBuffer {
    return new SharedArrayBuffer(RUNNING_SYSTEM_SLOTS * Int32Array.BYTES_PER_ELEMENT);
}

export class RunningSystemReader {
    private slots: Int32Array | undefined;
    private readonly names: string[] = [];

    public get nameOrNone(): string | undefined {
        return this.slots === undefined ? undefined : this.names[Atomics.load(this.slots, RUNNING_SLOT) - FIRST_SYSTEM];
    }

    public receive(data: unknown): boolean {
        if (typeof data !== "object" || data === null) return false;
        const {type, memory, name} = data as Partial<RunningSystemMessage>;
        if (type !== RUNNING_SYSTEM_MESSAGE_TYPE || !isSlotMemory(memory) || typeof name !== "string") return false;
        if (this.names.length >= MAX_SYSTEM_NAMES) return true;
        this.slots ??= sharedSlots(memory);
        this.names.push(name);
        return true;
    }
}
