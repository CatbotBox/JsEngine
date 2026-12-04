import type {SystemGroup} from "../src/engine/core";
import {systemOrderEntries, systemOrderNode} from "../src/toolchain/projectData/systemOrder";
import {textTreeLines} from "../src/toolchain/projectData/textTree";

export interface DumpCaseName {
    readonly demo: string;
    readonly backend: string;
}

function systemOrderText(root: SystemGroup): string {
    return textTreeLines(systemOrderEntries(root).map(systemOrderNode)).join("\n");
}

export class CaseDump {
    private readonly lines: string[] = [];
    private previous: string | undefined;

    public constructor(dumpCase: DumpCaseName) {
        this.lines.push(`== ${dumpCase.demo} ${dumpCase.backend}`);
    }

    public record(point: string, root: SystemGroup): void {
        const order = systemOrderText(root);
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
