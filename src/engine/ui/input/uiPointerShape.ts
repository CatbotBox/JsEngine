export type UiPointerShape = "default" | "text" | "pointer" | "resize" | "columnResize" | "rowResize";

export const UI_POINTER_SHAPES: readonly UiPointerShape[] = ["default", "text", "pointer", "resize", "columnResize", "rowResize"];
export const DEFAULT_POINTER_SHAPE: UiPointerShape = "default";

export function isUiPointerShape(value: unknown): value is UiPointerShape {
    return UI_POINTER_SHAPES.includes(value as UiPointerShape);
}
