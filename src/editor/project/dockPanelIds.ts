export type DockPanelKind = "hierarchy" | "systems" | "inspector" | "entitySystems" | "scene" | "game" | "ui" | "blueprint" | "project" | "console" | "history" | "settings" | "assets" | "network";
export type InstancedDockPanelKind = "scene";
export type DockPanelInstanceId<Kind extends InstancedDockPanelKind> = Kind | `${Kind}:${number}`;
export type SceneViewId = DockPanelInstanceId<"scene">;
export type ClientViewId = `client:${number}`;
export type DockPanelId = DockPanelKind | SceneViewId | ClientViewId;
export type GameViewId = "game";
export type UiViewId = "ui";
export type EditorViewportId = GameViewId | SceneViewId;
export type FramedViewId = SceneViewId | UiViewId;

export const DOCK_PANEL_KINDS: readonly DockPanelKind[] = ["hierarchy", "systems", "inspector", "entitySystems", "scene", "game", "ui", "blueprint", "project", "console", "history", "settings", "assets", "network"];
export const BOTTOM_PANELS: readonly DockPanelKind[] = ["project", "console", "history", "settings", "assets", "network"];
export const DEFAULT_BOTTOM_PANEL: DockPanelKind = "project";
export const CLIENT_VIEW_PREFIX = "client:";
export const FIRST_CLIENT = 1;
export const INSTANCED_DOCK_PANEL_KINDS: readonly InstancedDockPanelKind[] = ["scene"];
export const SCENE_VIEW_KIND: InstancedDockPanelKind = "scene";
export const FIRST_SCENE_VIEW: SceneViewId = SCENE_VIEW_KIND;
export const GAME_VIEW_ID: GameViewId = "game";
export const UI_VIEW_ID: UiViewId = "ui";
export const BLUEPRINT_PANEL: DockPanelKind = "blueprint";
export const FIRST_INSTANCE = 1;

const INSTANCE_SEPARATOR = ":";
const INSTANCE_NUMBER = /^[1-9]\d*$/;
const CLIENT_VIEW = /^client:([1-9]\d*)$/;
const CLIENT_NUMBER_GROUP = 1;
const KNOWN_KINDS: ReadonlySet<string> = new Set<string>(DOCK_PANEL_KINDS);
const INSTANCED_KINDS: ReadonlySet<string> = new Set<string>(INSTANCED_DOCK_PANEL_KINDS);

interface ParsedPanelId {
    readonly kind: DockPanelKind;
    readonly instance: number;
}

function parsePanelId(value: string): ParsedPanelId | undefined {
    const separator = value.indexOf(INSTANCE_SEPARATOR);
    if (separator < 0) return KNOWN_KINDS.has(value) ? {kind: value as DockPanelKind, instance: FIRST_INSTANCE} : undefined;
    const kind = value.slice(0, separator);
    const number = value.slice(separator + INSTANCE_SEPARATOR.length);
    if (!INSTANCED_KINDS.has(kind) || !INSTANCE_NUMBER.test(number)) return undefined;
    const instance = Number(number);
    return Number.isSafeInteger(instance) && instance > FIRST_INSTANCE ? {kind: kind as DockPanelKind, instance} : undefined;
}

export function isClientViewId(value: unknown): value is ClientViewId {
    return typeof value === "string" && CLIENT_VIEW.test(value);
}

export function clientViewId(client: number): ClientViewId {
    return `${CLIENT_VIEW_PREFIX}${client}`;
}

export function clientOfView(view: ClientViewId): number {
    return Number(CLIENT_VIEW.exec(view)?.[CLIENT_NUMBER_GROUP] ?? FIRST_CLIENT);
}

export function isDockPanelId(value: unknown): value is DockPanelId {
    return typeof value === "string" && (parsePanelId(value) !== undefined || isClientViewId(value));
}

export function isSceneViewId(value: unknown): value is SceneViewId {
    return typeof value === "string" && parsePanelId(value)?.kind === SCENE_VIEW_KIND;
}

export function isUiViewId(value: unknown): value is UiViewId {
    return value === UI_VIEW_ID;
}

export function isFramedViewId(value: unknown): value is FramedViewId {
    return isSceneViewId(value) || isUiViewId(value);
}

export function isInstancedDockPanelKind(kind: DockPanelKind): kind is InstancedDockPanelKind {
    return INSTANCED_KINDS.has(kind);
}

export function dockPanelKindOf(panel: DockPanelId): DockPanelKind {
    if (isClientViewId(panel)) return GAME_VIEW_ID;
    return parsePanelId(panel)?.kind ?? (panel as DockPanelKind);
}

export function dockPanelInstanceOf(panel: DockPanelId): number {
    return parsePanelId(panel)?.instance ?? FIRST_INSTANCE;
}

export function isFirstDockPanelInstance(panel: DockPanelId): boolean {
    return !isClientViewId(panel) && dockPanelInstanceOf(panel) === FIRST_INSTANCE;
}

export function dockPanelInstanceId<Kind extends InstancedDockPanelKind>(kind: Kind, instance: number): DockPanelInstanceId<Kind> {
    return instance === FIRST_INSTANCE ? kind : `${kind}${INSTANCE_SEPARATOR}${instance}` as DockPanelInstanceId<Kind>;
}

export function nextDockPanelInstance<Kind extends InstancedDockPanelKind>(kind: Kind, taken: Iterable<DockPanelId>): DockPanelInstanceId<Kind> {
    const used = new Set<DockPanelId>(taken);
    let instance = FIRST_INSTANCE;
    while (used.has(dockPanelInstanceId(kind, instance))) instance++;
    return dockPanelInstanceId(kind, instance);
}

export function dockPanelTitle(panel: DockPanelId, kindTitle: string): string {
    const instance = dockPanelInstanceOf(panel);
    return instance === FIRST_INSTANCE ? kindTitle : `${kindTitle} (${instance})`;
}
