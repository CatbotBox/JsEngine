import type {Command, CommandRegistry, VoidCommandSpec} from "./commandRegistry";

export type CommandHook = {readonly run: () => void} | {readonly plannedReason: string};

export type HookedCommandSpec = Omit<VoidCommandSpec, "run">;

export interface UnavailableHook {
    readonly unavailableReason: string;
}

export function hookedCommand(registry: CommandRegistry, spec: HookedCommandSpec, hook: CommandHook): Command<void> {
    if ("plannedReason" in hook) return registry.addPlanned({id: spec.id, category: spec.category, label: spec.label, shortcuts: spec.shortcuts, reason: hook.plannedReason});
    return registry.add({...spec, run: hook.run});
}

export function isUnavailable<T extends object>(hook: T | UnavailableHook): hook is UnavailableHook {
    return "unavailableReason" in hook;
}
