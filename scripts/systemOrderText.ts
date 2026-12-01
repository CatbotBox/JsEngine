import {SystemGroup} from "../src/engine/core";
import type {System} from "../src/engine/core";

const INDENT = "  ";
const ROOT_DEPTH = 0;

export interface DumpCaseName {
    readonly demo: string;
    readonly backend: string;
}

function systemOrderLines(group: SystemGroup, depth: number, lines: string[]): string[] {
    for (const system of group.systems) {
        lines.push(systemLine(system, depth));
        if (system instanceof SystemGroup) systemOrderLines(system, depth + 1, lines);
    }
    return lines;
}

function systemLine(system: System, depth: number): string {
    const disabledMarker = system.enabled ? "" : " [disabled]";
    return `${INDENT.repeat(depth)}${system.constructor.name}${disabledMarker}`;
}

export class CaseDump {
    private readonly lines: string[] = [];
    private previous: string | undefined;

    public constructor(dumpCase: DumpCaseName) {
        this.lines.push(`== ${dumpCase.demo} ${dumpCase.backend}`);
    }

    public record(point: string, root: SystemGroup): void {
        const order = systemOrderLines(root, ROOT_DEPTH, []).join("\n");
        if (order === this.previous) {
            this.lines.push(`unchanged after ${point}`);
            return;
        }
        this.previous = order;
        this.lines.push(`-- after ${point}`, order);
    }

    public text(): string {
        return this.lines.join("\n");
    }
}
