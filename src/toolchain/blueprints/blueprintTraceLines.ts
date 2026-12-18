import {BLUEPRINT_TRACE_DEFINE} from "../../engine/blueprints/blueprintTraceCalls";
import {
    BLUEPRINT_GRAPH_TRACE,
    BLUEPRINT_TRACE_GRAPH_TYPE,
    ENTER_TRACED_FUNCTION,
    ENTITIES_INCLUDING_DISABLED,
    ENTITY_ONLY_ROWS,
    LEAVE_TRACED_FUNCTION,
    RETURN_FROM_TRACED_FUNCTION,
    TRACE_ENTER,
    TRACE_NODE,
    TRACE_PURE,
    TRACE_VALUE,
    TRACED_ROWS,
    TRACED_ROWS_OF,
} from "./blueprintEngineNames";
import {WORLD_PARAMETER} from "./blueprintInteropNames";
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

    public pureValue(nodeId: string, pin: string, text: string, consumerId: string): BlueprintExpression {
        const entered = `${this.module.value(TRACE_ENTER)}(${this.local}${ARGUMENT_SEPARATOR}${JSON.stringify(nodeId)})`;
        const place = [entered, JSON.stringify(nodeId), JSON.stringify(pin), text, JSON.stringify(consumerId)].join(ARGUMENT_SEPARATOR);
        return atomic(`${this.module.value(TRACE_PURE)}(${place})`);
    }

    public enterFunction(graph: string, path: string): string {
        const call = `${this.module.value(ENTER_TRACED_FUNCTION)}(${[WORLD_PARAMETER, this.local, JSON.stringify(graph), JSON.stringify(path)].join(ARGUMENT_SEPARATOR)})`;
        return `if (${BLUEPRINT_TRACE_DEFINE}) ${this.local} = ${call};`;
    }

    public leaveFunction(): string {
        return `if (${BLUEPRINT_TRACE_DEFINE}) ${this.module.value(LEAVE_TRACED_FUNCTION)}(${this.local});`;
    }

    public returned(traced: string, plain: string): string {
        return `${BLUEPRINT_TRACE_DEFINE} ? ${this.module.value(RETURN_FROM_TRACED_FUNCTION)}(${this.local}${ARGUMENT_SEPARATOR}${traced}) : ${plain}`;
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
