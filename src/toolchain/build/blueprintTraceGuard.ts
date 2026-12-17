import {BLUEPRINT_TRACE_DEFINE} from "../../engine/blueprints/blueprintTraceCalls";
import {repoRelative} from "../repoPaths";

const TRACE_RUNTIME_MODULE = /src[\\/]engine[\\/]blueprints[\\/](index|blueprintTrace\w*)\.ts$/;
const TRACE_CONSTANT = BLUEPRINT_TRACE_DEFINE.slice(BLUEPRINT_TRACE_DEFINE.lastIndexOf(".") + 1);

export interface TracedBundle {
    readonly name: string;
    readonly modules: readonly string[];
    readonly text: string;
}

export function blueprintTraceInGameBundle(bundle: TracedBundle): string[] {
    const modules = bundle.modules.filter(module => TRACE_RUNTIME_MODULE.test(module));
    const problems = modules.map(module => `${bundle.name}: a game bundle contains ${repoRelative(module)}, the blueprint trace runtime only editor worlds carry`);
    if (bundle.text.includes(TRACE_CONSTANT)) problems.push(`${bundle.name}: a game bundle still reads ${TRACE_CONSTANT}, which game builds define as false`);
    return problems;
}
