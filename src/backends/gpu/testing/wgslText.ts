import {wgslFloat} from "../shaders/wgsl";

export interface WgslField {
    readonly name: string;
    readonly type: string;
}

export function wgslFieldsOf(code: string, struct: string): WgslField[] {
    const body = new RegExp(`struct ${struct} \\{([^}]*)\\}`).exec(code)?.[1] ?? "";
    return [...body.matchAll(/(\w+): ([^,\n]+),?/g)].map(([, name, type]) => ({name, type: type.trim()}));
}

export function wgslFieldNamesOf(code: string, struct: string): string[] {
    return wgslFieldsOf(code, struct).map(field => field.name);
}

export function missingFrom(code: string, snippets: readonly string[]): string[] {
    return snippets.filter(snippet => !code.includes(snippet));
}

export function wrongConstantsIn(code: string, type: "f32" | "u32" | "i32", constants: Readonly<Record<string, number>>): string[] {
    return missingFrom(code, Object.entries(constants).map(([name, value]) => `const ${name}: ${type} = ${type === "f32" ? wgslFloat(value) : type === "u32" ? `${value}u` : value};`));
}

export function bindingsOf(layout: GPUBindGroupLayoutDescriptor): number[] {
    return [...layout.entries].map(entry => entry.binding);
}

export function undeclaredBindingsIn(code: string, group: number, layout: GPUBindGroupLayoutDescriptor): string[] {
    return missingFrom(code, bindingsOf(layout).map(binding => `@group(${group}) @binding(${binding})`));
}

export function wgslFunctionBody(code: string, signatureStart: string): string {
    const start = code.indexOf(signatureStart);
    const ends = [code.indexOf("\nfn ", start + signatureStart.length), code.indexOf("\n@", start + signatureStart.length)].filter(end => end > start);
    return code.slice(start, ends.length === 0 ? code.length : Math.min(...ends));
}
