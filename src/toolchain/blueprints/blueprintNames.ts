const IDENTIFIER_PATTERN = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const WORD_BREAK_PATTERN = /[^A-Za-z0-9_$]+([A-Za-z0-9_$]?)/g;
const LEADING_DIGIT_PATTERN = /^[0-9]/;
const LEADING_DIGIT_PREFIX = "_";
const EMPTY_IDENTIFIER = "value";
const DUPLICATE_SEPARATOR = "_";
const FIRST_DUPLICATE = 2;

export function isIdentifier(text: string): boolean {
    return IDENTIFIER_PATTERN.test(text);
}

export function propertyKey(key: string): string {
    return isIdentifier(key) ? key : JSON.stringify(key);
}

export function propertyAccess(object: string, key: string): string {
    return isIdentifier(key) ? `${object}.${key}` : `${object}[${JSON.stringify(key)}]`;
}

export function optionalPropertyAccess(object: string, key: string): string {
    return isIdentifier(key) ? `${object}?.${key}` : `${object}?.[${JSON.stringify(key)}]`;
}

export function lowerFirst(text: string): string {
    return text.charAt(0).toLowerCase() + text.slice(1);
}

export function upperFirst(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1);
}

export function identifierFrom(text: string): string {
    const joined = text.replace(WORD_BREAK_PATTERN, (_, next: string) => next.toUpperCase());
    if (joined === "") return EMPTY_IDENTIFIER;
    return LEADING_DIGIT_PATTERN.test(joined) ? `${LEADING_DIGIT_PREFIX}${joined}` : joined;
}

export function settingPath(setting: string): string {
    return `values.${setting}`;
}

export class BlueprintNames {
    private readonly taken: Set<string>;

    public constructor(reserved: Iterable<string> = []) {
        this.taken = new Set(reserved);
    }

    public isTaken(name: string): boolean {
        return this.taken.has(name);
    }

    public claim(hint: string): string {
        let name = hint;
        for (let suffix = FIRST_DUPLICATE; this.taken.has(name); suffix++) name = `${hint}${DUPLICATE_SEPARATOR}${suffix}`;
        this.taken.add(name);
        return name;
    }
}
