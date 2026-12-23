import type {World} from "@jsengine/engine/core";
import {LaunchParameters} from "@jsengine/engine/project";
import type {ReaderTheme} from "../look/readerLook";
import type {SideMenu} from "../shell/shellLayout";
import type {ReaderPlace} from "./readerHistory";

export type TabMessage =
    | {readonly kind: "hello", readonly index: number}
    | {readonly kind: "visit", readonly index: number, readonly place: ReaderPlace};

type ReaderMessage =
    | {readonly kind: "hello"}
    | {readonly kind: "opened", readonly index: number, readonly place: ReaderPlace, readonly title: string, readonly replaces: boolean}
    | {readonly kind: "leave", readonly url: string}
    | {readonly kind: "step", readonly steps: number}
    | {readonly kind: "theme", readonly theme: ReaderTheme}
    | {readonly kind: "menu", readonly menu: SideMenu};

export interface TabPort {
    postMessage(message: unknown): void;
    onmessage: ((event: MessageEvent) => void) | null;
}

const CHANNEL_PARAMETER = "channel";

function fieldsOf(value: unknown): Readonly<Record<string, unknown>> {
    return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
}

export function tabMessageOf(data: unknown): TabMessage | undefined {
    const {kind, index, address, heading} = fieldsOf(data);
    if (typeof index !== "number" || !Number.isSafeInteger(index) || index < 0) return undefined;
    if (kind === "hello") return {kind, index};
    return kind === "visit" && typeof address === "string" && typeof heading === "string" ? {kind, index, place: {address, heading}} : undefined;
}

export class TabChannel {
    private readonly _received: TabMessage[] = [];
    private _answered = false;

    public constructor(private readonly port: TabPort) {
        port.onmessage = ({data}) => this.receive(data);
        this.send({kind: "hello"});
    }

    public get answered(): boolean {
        return this._answered;
    }

    public takeReceived(): readonly TabMessage[] {
        return this._received.splice(0);
    }

    public send(message: ReaderMessage): void {
        this.port.postMessage(message);
    }

    private receive(data: unknown): void {
        const message = tabMessageOf(data);
        if (message === undefined) return;
        this._answered = true;
        this._received.push(message);
    }
}

export function tabChannelOf(world: World): TabChannel | undefined {
    const name = world.resources.tryGet(LaunchParameters)?.get(CHANNEL_PARAMETER);
    return name === undefined || typeof BroadcastChannel === "undefined" ? undefined : new TabChannel(new BroadcastChannel(name) as TabPort);
}
