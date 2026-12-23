const EXAMPLE_MARKER = /^example:\s*(\S.*)$/s;
const MARKER_WORDS = /\s+/;
const EXAMPLE_FIELD = /^(\w+)\.(\w+)$/;

export interface ExampleField {
    readonly component: string;
    readonly field: string;
}

export interface ExampleMarker {
    readonly folder: string;
    readonly fields: readonly ExampleField[];
}

export function isExampleMarker(commentText: string): boolean {
    return EXAMPLE_MARKER.test(commentText);
}

export function exampleMarkerOf(commentText: string): ExampleMarker | undefined {
    const target = EXAMPLE_MARKER.exec(commentText)?.[1].trim();
    if (target === undefined) return undefined;
    const [folder, ...fields] = target.split(MARKER_WORDS);
    return {
        folder,
        fields: fields.map(field => {
            const names = EXAMPLE_FIELD.exec(field);
            if (names === null) throw new Error(`"${field}" in the example marker of ${folder} is not written Component.field`);
            return {component: names[1], field: names[2]};
        }),
    };
}
