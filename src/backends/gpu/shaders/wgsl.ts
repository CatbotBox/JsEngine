const ONE_DECIMAL = 1;
const WGSL_PLACEHOLDER = /\{\{([A-Z][A-Z0-9_]*)\}\}/g;

export function wgslFloat(value: number): string {
    return Number.isInteger(value) ? value.toFixed(ONE_DECIMAL) : String(value);
}

export function numberedLocationValues(placeholderPrefix: string, firstLocation: number, count: number): Record<string, string> {
    return Object.fromEntries(Array.from({length: count}, (_, index) => [`${placeholderPrefix}_${index}_LOCATION`, String(firstLocation + index)]));
}

export function fillWgslPlaceholders(template: string, values: Readonly<Record<string, string>>): string {
    const used = new Set<string>();
    const filled = template.replace(WGSL_PLACEHOLDER, (_, name: string) => {
        if (!Object.hasOwn(values, name)) throw new Error(`WGSL placeholder {{${name}}} has no value`);
        used.add(name);
        return values[name];
    });
    const unused = Object.keys(values).filter(name => !used.has(name));
    if (unused.length > 0) throw new Error(`WGSL placeholder values never used: ${unused.join(", ")}`);
    return filled;
}
