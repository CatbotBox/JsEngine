import type {Entity, World} from "@jsengine/engine/core";
import {PROJECT_TARGETS} from "@jsengine/engine/project";
import type {ProjectTarget} from "@jsengine/engine/project";
import {BUILD_ALL_TEXT, BUILD_LOADING_TEXT, BUILD_OUTPUT_HINT, BUILD_TEXT, BUILD_WINDOW_TITLE, PACKAGE_TEXT} from "../../model/buildTargetStatus";
import {CLOSE_TEXT} from "../../model/preferencesTexts";
import {PACKAGED_TARGET} from "../../project/projectServerApi";
import {buttonParts, columnLayout, DIALOG_BUTTON_GAP, DIALOG_ROW_GAP, DialogTree, fillWidth, fixedWidth, NO_TEXT, primaryButtonParts, rowLayout, textOf, wrappedTextParts} from "./dialogTree";
import type {ShownDialog} from "./dialogSystem";

export interface BuildTargetRow {
    readonly target: ProjectTarget;
    readonly block: Entity;
    readonly status: Entity;
    readonly details: Entity;
    readonly build: Entity;
    readonly packageButton: Entity | undefined;
}

export interface BuildWindowModal extends ShownDialog {
    readonly notice: Entity;
    readonly loading: Entity;
    readonly rows: readonly BuildTargetRow[];
    readonly buildAll: Entity;
    readonly close: Entity;
}

const DIALOG_NAME = "build";
const NAME_WIDTH = 10;
const STATUS_WIDTH = 48;
export const BUILD_WINDOW_WIDTH = 76;

function targetRow(tree: DialogTree, target: ProjectTarget): BuildTargetRow {
    const block = tree.add(tree.dialog, target, [columnLayout(DIALOG_ROW_GAP)]);
    const header = tree.add(block, `${target}Header`, [rowLayout(DIALOG_BUTTON_GAP)]);
    tree.add(header, `${target}Name`, [textOf(target), fixedWidth(NAME_WIDTH)]);
    const status = tree.add(header, `${target}Status`, [textOf(NO_TEXT, tree.look.note), fixedWidth(STATUS_WIDTH)]);
    const build = tree.add(header, `${target}Build`, buttonParts(BUILD_TEXT));
    const packageButton = target === PACKAGED_TARGET ? tree.add(header, `${target}Package`, buttonParts(PACKAGE_TEXT)) : undefined;
    const details = tree.add(block, `${target}Details`, wrappedTextParts(NO_TEXT, BUILD_WINDOW_WIDTH, tree.look.problem));
    return {target, block, status, details, build, packageButton};
}

export function spawnBuildWindowModal(world: World): BuildWindowModal {
    const tree = new DialogTree(world, DIALOG_NAME, BUILD_WINDOW_TITLE);
    const notice = tree.add(tree.dialog, "notice", wrappedTextParts(NO_TEXT, BUILD_WINDOW_WIDTH, tree.look.warning));
    const loading = tree.add(tree.dialog, "loading", [textOf(BUILD_LOADING_TEXT, tree.look.note)]);
    const rows = PROJECT_TARGETS.map(target => targetRow(tree, target));
    const footer = tree.add(tree.dialog, "footer", [rowLayout(DIALOG_BUTTON_GAP, "spaceBetween"), fillWidth()]);
    tree.add(footer, "hint", [textOf(BUILD_OUTPUT_HINT, tree.look.note)]);
    const buttons = tree.add(footer, "buttons", [rowLayout(DIALOG_BUTTON_GAP)]);
    const buildAll = tree.add(buttons, "buildAll", primaryButtonParts(BUILD_ALL_TEXT, tree.look));
    const close = tree.add(buttons, "close", buttonParts(CLOSE_TEXT));
    tree.finish();
    return {modal: tree.modal, firstFocus: buildAll, notice, loading, rows, buildAll, close};
}
