import {BLUEPRINT_TRACE_DEFINE} from "../../engine/blueprints/blueprintTraceCalls";
import {
    BLUEPRINT_GRAPH_TRACE,
    BLUEPRINT_TRACE_GRAPH_TYPE,
    ENTITIES_INCLUDING_DISABLED,
    ENTITY_ONLY_ROWS,
    TRACE_NODE,
    TRACE_VALUE,
    TRACED_ROWS,
    TRACED_ROWS_OF,
} from "./blueprintEngineNames";
import type {BlueprintModule} from "./blueprintModule";
import {atomic, compound} from "./blueprintNodeDefinition";
import type {BlueprintExpression} from "./blueprintNodeDefinition";

const TRACE_LOCAL = "trace";
const ARGUMENT_SEPARATOR = ", ";

export class BlueprintTraceLines {
    private readonly local: string;

    public constructor(private readonly module: BlueprintModule) {
        this.local = module.names.claim(TRACE_LOCAL);
    }

    public declaration(): string {
        return `let ${this.local}: ${this.module.type(BLUEPRINT_TRACE_GRAPH_TYPE)} | undefined;`;
    }

    public resolve(graph: string, path: string): string {
        const call = `${this.module.value(BLUEPRINT_GRAPH_TRACE)}(this${ARGUMENT_SEPARATOR}${JSON.stringify(graph)}${ARGUMENT_SEPARATOR}${JSON.stringify(path)})`;
        return `if (${BLUEPRINT_TRACE_DEFINE}) ${this.local} = ${call};`;
    }

    public ran(nodeId: string): string {
        return `if (${BLUEPRINT_TRACE_DEFINE}) ${this.module.value(TRACE_NODE)}(${this.local}${ARGUMENT_SEPARATOR}${JSON.stringify(nodeId)});`;
    }

    public value(nodeId: string, pin: string, text: string): BlueprintExpression {
        const place = [this.local, JSON.stringify(nodeId), JSON.stringify(pin), text].join(ARGUMENT_SEPARATOR);
        return atomic(`${this.module.value(TRACE_VALUE)}(${place})`);
    }

    public guarded(traced: BlueprintExpression, plain: BlueprintExpression): BlueprintExpression {
        const choice = `${BLUEPRINT_TRACE_DEFINE} ? ${traced.text} : ${plain.text}`;
        return plain.atomic ? atomic(`(${choice})`) : compound(choice);
    }

    public rows(callback: string): string {
        return `${this.module.value(TRACED_ROWS_OF)}(${this.local}${ARGUMENT_SEPARATOR}${callback})`;
    }

    public rowOptions(includeDisabled: boolean): string {
        return this.module.value(includeDisabled ? ENTITIES_INCLUDING_DISABLED : TRACED_ROWS);
    }

    public entityOnlyRows(): string {
        return this.module.value(ENTITY_ONLY_ROWS);
    }

    public streams(traced: string, plain: string): readonly string[] {
        return [`if (${BLUEPRINT_TRACE_DEFINE}) ${traced}`, `else ${plain}`];
    }
}
