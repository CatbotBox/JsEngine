import type {Component, Entity, EntityCommandBuffer, World} from "@jsengine/engine/core";
import {HostedProjects} from "@jsengine/engine/hostedWorlds";
import {PARTICLE_EFFECT_TYPE_NAME} from "@jsengine/engine/particles";
import {Children} from "@jsengine/engine/translation";
import {NO_TAB_STOP, UiFocusable, UiInteractable, UiTooltip} from "@jsengine/engine/ui";
import type {DataAssetDraft} from "../../model/dataAssetDrafts";
import type {ProjectFileSystem} from "../../project/projectFileSystem";
import {buttonParts, columnLayout, fillWidth, NO_TEXT, rowLayout, wrappedText} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import type {FieldFormBuilder} from "./fieldFormBuilder";
import {ParticlePreview} from "./particlePreview";

export const PAUSE_TEXT = "Pause";
export const PLAY_TEXT = "Play";
export const RESTART_TEXT = "Restart";
export const STEP_TEXT = "Step";

const NAME_PREFIX = "dataAssets.particles";
const LEAST_VIEW_ROWS = 4;
const WIDTH_SHARE = 0.75;
const WHOLE_HEIGHT = 1;
const ROWS_GAP = 0;
const BUTTONS_GAP = 1;

export interface ParticlePreviewParts {
    readonly preview: ParticlePreview;
    readonly restart: Entity;
    readonly pause: Entity;
    readonly step: Entity;
    readonly status: Entity;
}

export interface BuiltParticlePreview {
    readonly root: Entity;
    readonly parts: ParticlePreviewParts;
}

function buttonWithTooltip(text: string, tooltip: string): Component[] {
    return [...buttonParts(text), Object.assign(new UiTooltip(), {text: tooltip})];
}

function viewParts({hosted}: ParticlePreview): Component[] {
    return [
        hosted,
        Object.assign(new UiInteractable(), {click: false}),
        Object.assign(new UiFocusable(), {tabIndex: NO_TAB_STOP, focusOnClick: false}),
        Object.assign(fillWidth(), {heightMode: "fill", height: WHOLE_HEIGHT, minHeight: LEAST_VIEW_ROWS}),
    ];
}

export function buildParticlePreview(world: World, buffer: EntityCommandBuffer, builder: FieldFormBuilder, parent: Entity, draft: DataAssetDraft, files: ProjectFileSystem): BuiltParticlePreview | undefined {
    const projects = world.resources.tryGet(HostedProjects);
    if (draft.type !== PARTICLE_EFFECT_TYPE_NAME || projects === undefined) return undefined;
    const preview = new ParticlePreview(world, projects, files, draft.path);
    const root = builder.child(parent, NAME_PREFIX, [columnLayout(ROWS_GAP), Object.assign(fillWidth(), {width: WIDTH_SHARE, heightMode: "fill", height: WHOLE_HEIGHT})]);
    const view = builder.child(root, `${NAME_PREFIX}.view`, viewParts(preview));
    const row = builder.child(root, `${NAME_PREFIX}.buttons`, [rowLayout(BUTTONS_GAP), fillWidth()]);
    const restart = builder.child(row, `${NAME_PREFIX}.restart`, buttonWithTooltip(RESTART_TEXT, "Start the effect again"));
    const pause = builder.child(row, `${NAME_PREFIX}.pause`, buttonWithTooltip(PAUSE_TEXT, "Hold the particles where they are, or let them go on"));
    const step = builder.child(row, `${NAME_PREFIX}.step`, buttonWithTooltip(STEP_TEXT, "Pause and move the particles on by one step of the game"));
    const status = builder.child(root, `${NAME_PREFIX}.status`, [wrappedText(NO_TEXT, editorAppLookOf(world).note), fillWidth()]);
    buffer.addComponents(row, [new Children(restart, pause, step)]);
    buffer.addComponents(root, [new Children(view, row, status)]);
    return {root, parts: {preview, restart, pause, step, status}};
}
