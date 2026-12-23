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
