export const STARTER_SCENE_FILE = "scenes/main.scene.json";

export const NEW_PROJECT_TEMPLATES = ["empty", "2d", "3d"] as const;

export type NewProjectTemplate = typeof NEW_PROJECT_TEMPLATES[number];

export const DEFAULT_NEW_PROJECT_TEMPLATE: NewProjectTemplate = "empty";

export const NEW_PROJECT_TEMPLATE_LABELS: Readonly<Record<NewProjectTemplate, string>> = {
    empty: "Empty",
    "2d": "2D",
    "3d": "3D",
};

export const NEW_PROJECT_TEMPLATE_DESCRIPTIONS: Readonly<Record<NewProjectTemplate, string>> = {
    empty: "a start scene with a camera",
    "2d": "a camera, a sprite the arrow keys or WASD move, and a title, pause and settings menu",
    "3d": "a camera, a light, a cube and a script that spins it",
};

export function isNewProjectTemplate(value: unknown): value is NewProjectTemplate {
    return typeof value === "string" && (NEW_PROJECT_TEMPLATES as readonly string[]).includes(value);
}
