import {BLUEPRINT_TRACE_DEFINE} from "../../engine/blueprints/blueprintTraceCalls";

const LIST_SEPARATOR = ", ";
const PARTIAL_ENTRY = "isPartial: true";

function listEntry(key: string, names: readonly string[]): string[] {
    return names.length === 0 ? [] : [`${key}: [${names.join(LIST_SEPARATOR)}]`];
}

export class ResourceUses {
    private readonly read = new Set<string>();
    private readonly written = new Set<string>();
    private readonly called = new Set<string>();
    private callsScripts = false;

    public reads(className: string): void {
        this.read.add(className);
    }

    public writes(className: string): void {
        this.written.add(className);
    }

    public callsFunction(name: string): void {
        this.called.add(name);
    }

    public callsScript(): void {
        this.callsScripts = true;
    }

    public withCalled(usesByFunction: ReadonlyMap<string, ResourceUses>): ResourceUses {
        const all = new ResourceUses(), pending: ResourceUses[] = [this], added = new Set<string>();
        for (let uses = pending.pop(); uses !== undefined; uses = pending.pop()) {
            uses.read.forEach(name => all.read.add(name));
            uses.written.forEach(name => all.written.add(name));
            all.callsScripts ||= uses.callsScripts;
            for (const name of uses.called) {
                const called = usesByFunction.get(name);
                if (called === undefined || added.has(name)) continue;
                added.add(name);
                pending.push(called);
            }
        }
        return all;
    }

    public get namesAny(): boolean {
        return this.read.size > 0 || this.written.size > 0;
    }

    public declaration(): string {
        const onlyRead = [...this.read].filter(name => !this.written.has(name)).sort(), written = [...this.written].sort();
        const entries = [...listEntry("reads", onlyRead), ...listEntry("writes", written), ...(this.callsScripts ? [PARTIAL_ENTRY] : [])];
        return `if (${BLUEPRINT_TRACE_DEFINE}) this.declaredResources = {${entries.join(LIST_SEPARATOR)}};`;
    }
}
