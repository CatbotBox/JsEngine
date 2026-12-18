import {STARTED_TAG_SUFFIX, SYSTEM_SUFFIX} from "./blueprintRenames";

export const BLUEPRINT_COMPONENT_NAME_PATTERN = /^[A-Z][A-Za-z0-9_]*$/;
export const BLUEPRINT_NAME_EXAMPLE = "EnemyChaser";

const FIRST_LETTER_LENGTH = 1;

export function blueprintComponentNameOf(name: string): string {
    const trimmed = name.trim();
    return trimmed.slice(0, FIRST_LETTER_LENGTH).toUpperCase() + trimmed.slice(FIRST_LETTER_LENGTH);
}

export function blueprintFileStemOf(name: string): string {
    const trimmed = name.trim();
    return trimmed.slice(0, FIRST_LETTER_LENGTH).toLowerCase() + trimmed.slice(FIRST_LETTER_LENGTH);
}

export function blueprintDeclaredNamesOf(componentName: string): readonly string[] {
    return [componentName, `${componentName}${STARTED_TAG_SUFFIX}`, `${componentName}${SYSTEM_SUFFIX}`];
}

export function blueprintComponentNameProblem(componentName: string, takenNames: ReadonlySet<string>): string | undefined {
    if (!BLUEPRINT_COMPONENT_NAME_PATTERN.test(componentName)) {
        return `${JSON.stringify(componentName)} must start with a letter and hold only letters, digits and underscores, such as ${BLUEPRINT_NAME_EXAMPLE}`;
    }
    const clash = blueprintDeclaredNamesOf(componentName).find(name => takenNames.has(name));
    return clash === undefined ? undefined : `${clash} is already the name of a component, resource, system or blueprint`;
}
