const PULSE_MESSAGE_TYPE = "jsengine-editor-pulse";

export interface PulseMessage {
    readonly type: typeof PULSE_MESSAGE_TYPE;
    readonly id: number;
}

export interface PulseScope {
    postMessage(message: unknown): void;
    addEventListener(type: "message", listener: (event: {readonly data: unknown}) => void): void;
}

export function pulseMessage(id: number): PulseMessage {
    return {type: PULSE_MESSAGE_TYPE, id};
}

export function pulseIdOf(data: unknown): number | undefined {
    if (typeof data !== "object" || data === null) return undefined;
    const {type, id} = data as Partial<PulseMessage>;
    return type === PULSE_MESSAGE_TYPE && typeof id === "number" ? id : undefined;
}

export function answerPulses(scope: PulseScope): void {
    scope.addEventListener("message", event => {
        const id = pulseIdOf(event.data);
        if (id !== undefined) scope.postMessage(pulseMessage(id));
    });
}
