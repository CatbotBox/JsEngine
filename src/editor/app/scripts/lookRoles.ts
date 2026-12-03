import type {TextColor} from "@jsengine/engine/rendering";
import type {EditorAppLook, EditorAppLookRoleName} from "./editorAppLook";

export type LookRoleTarget = "box" | "button" | "text";

export const LOOK_ROLE_TARGETS: Readonly<Record<EditorAppLookRoleName, LookRoleTarget>> = {
    surface: "box",
    bar: "box",
    panel: "box",
    field: "box",
    nativeField: "box",
    overlay: "box",
    raisedButton: "button",
    heading: "text",
    note: "text",
};

const LOOK_ROLE_NAMES = Object.keys(LOOK_ROLE_TARGETS);

export function lookRoleNamed(role: string): EditorAppLookRoleName {
    if (!LOOK_ROLE_NAMES.includes(role)) throw new Error(`EditorAppLookRole names "${role}", which is not one of the look roles ${LOOK_ROLE_NAMES.join(", ")}`);
    return role as EditorAppLookRoleName;
}

export function lookRoleColor(look: EditorAppLook, role: string, target: LookRoleTarget): TextColor | undefined {
    const name = lookRoleNamed(role);
    return LOOK_ROLE_TARGETS[name] === target ? look.roles[name] : undefined;
}
