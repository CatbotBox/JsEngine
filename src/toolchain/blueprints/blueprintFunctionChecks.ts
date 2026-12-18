import type {BlueprintFunction} from "../../engine/blueprints/blueprintDocument";
import {nameProblemOf, parameterNameProblemOf} from "./blueprintCustomEvents";
import {CALL_RESERVED_PINS, FUNCTION_CALL_NODE_TYPE, FUNCTION_ENTRY_NODE_TYPE, FUNCTION_SETTING} from "./blueprintInteropNames";
import {LOCAL_NAMES, STARTED_TAG_SUFFIX, SYSTEM_SUFFIX} from "./blueprintModule";
import {isIdentifier} from "./blueprintNames";
import type {BlueprintProblems} from "./blueprintProblems";
import type {BlueprintScope} from "./blueprintScope";

type VisitState = "visiting" | "visited";

const ENTRY_COUNT = 1;
const CALL_SEPARATOR = " -> ";
const NO_MODULE_NAMES: ReadonlySet<string> = new Set<string>();

function calledBy(graphFunction: BlueprintFunction, known: ReadonlyMap<string, BlueprintFunction>): string[] {
    return graphFunction.nodes.flatMap(node => {
        const called = node.values[FUNCTION_SETTING];
        return node.type === FUNCTION_CALL_NODE_TYPE && typeof called === "string" && known.has(called) ? [called] : [];
    });
}

export class FunctionChecks {
    private readonly ownNames: ReadonlySet<string>;

    public constructor(private readonly scope: BlueprintScope, private readonly problems: BlueprintProblems) {
        const name = scope.document.component.name;
        this.ownNames = new Set([name, `${name}${STARTED_TAG_SUFFIX}`, `${name}${SYSTEM_SUFFIX}`, ...LOCAL_NAMES]);
    }

    public check(): void {
        this.scope.document.functions.forEach((graphFunction, index) => {
            const subject = `functions[${index}]`;
            this.checkName(graphFunction.name, `${subject}.name`);
            graphFunction.inputs.forEach((input, inputIndex) => {
                const problem = parameterNameProblemOf(input.name, this.scope.moduleNames);
                if (problem !== undefined) this.problems.graph(`${subject}.inputs[${inputIndex}].name`, problem);
            });
            this.checkOutputs(graphFunction, subject);
            const entries = graphFunction.nodes.filter(node => node.type === FUNCTION_ENTRY_NODE_TYPE).length;
            if (entries !== ENTRY_COUNT) this.problems.graph(`${subject}.nodes`, `${graphFunction.name} needs exactly one ${FUNCTION_ENTRY_NODE_TYPE} node, and it has ${entries}`);
        });
        this.checkRecursion();
    }

    private checkName(name: string, subject: string): void {
        const problem = this.ownNames.has(name) ? `${name} is already a name the graph's module uses` : nameProblemOf(name, NO_MODULE_NAMES);
        if (problem !== undefined) this.problems.graph(subject, problem);
    }

    private checkOutputs(graphFunction: BlueprintFunction, subject: string): void {
        const inputs = new Set(graphFunction.inputs.map(input => input.name));
        graphFunction.outputs.forEach((output, index) => {
            const outputSubject = `${subject}.outputs[${index}].name`;
            if (!isIdentifier(output.name)) this.problems.graph(outputSubject, `${output.name} must be an identifier: letters, digits, _ and $, not starting with a digit`);
            else if (CALL_RESERVED_PINS.includes(output.name)) this.problems.graph(outputSubject, `${output.name} is taken; outputs cannot be named ${CALL_RESERVED_PINS.join(", ")}`);
            else if (inputs.has(output.name)) this.problems.graph(outputSubject, `${output.name} is already one of ${graphFunction.name}'s inputs`);
        });
    }

    private checkRecursion(): void {
        const known = this.scope.functions;
        const states = new Map<string, VisitState>();
        const path: string[] = [];
        const visit = (name: string): void => {
            states.set(name, "visiting");
            path.push(name);
            for (const next of calledBy(known.get(name)!, known)) {
                const state = states.get(next);
                if (state === "visiting") this.reportCycle([...path.slice(path.indexOf(next)), next]);
                else if (state === undefined) visit(next);
            }
            path.pop();
            states.set(name, "visited");
        };
        for (const name of known.keys()) if (!states.has(name)) visit(name);
    }

    private reportCycle(cycle: readonly string[]): void {
        const [first] = cycle;
        const index = this.scope.document.functions.findIndex(graphFunction => graphFunction.name === first);
        this.problems.graph(`functions[${index}]`, `${first} calls itself through ${cycle.join(CALL_SEPARATOR)}; graph functions cannot recurse`);
    }
}
