import type {DomListenerOptions} from "../domInputEvents";

interface Registration {
    readonly type: string;
    readonly listener: (event: never) => void;
    readonly options?: DomListenerOptions;
}

export class FakeDomTarget {
    public readonly registrations: Registration[] = [];
    public readonly descendants = new Set<unknown>();

    public addEventListener(type: string, listener: (event: never) => void, options?: DomListenerOptions): void {
        this.registrations.push({type, listener, options});
    }

    public removeEventListener(type: string, listener: (event: never) => void, options?: DomListenerOptions): void {
        const index = this.registrations.findIndex(each => each.type === type && each.listener === listener && each.options?.capture === options?.capture);
        if (index >= 0) this.registrations.splice(index, 1);
    }

    public contains(other: unknown): boolean {
        return other === this || this.descendants.has(other);
    }

    public listenersOf(type: string): Registration[] {
        return this.registrations.filter(each => each.type === type);
    }

    public dispatch<E extends object>(type: string, event: E = {} as E): E {
        for (const {listener} of this.listenersOf(type)) (listener as (event: E) => void)(event);
        return event;
    }
}
