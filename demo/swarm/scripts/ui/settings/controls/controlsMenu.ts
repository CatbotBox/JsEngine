import {BeforeTranslationSystemGroup, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {actionStepWithoutKeyDown, Input} from "@jsengine/engine/input";
import type {InputAction} from "@jsengine/engine/input";
import {enabledMenuButtonOf} from "@jsengine/engine/ui/gameMenu";
import {closeUiModal, UiFocus, UiModal, WITHOUT_CANCEL} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../../../../generated/inputActions";
import type {ProjectInputActions} from "../../../../generated/inputActions";
import {SwarmConfig} from "../../../../generated/resources";
import {playUiConfirmSound, playUiNavigateSound} from "../../../audio/cueSounds";
import {AssignmentResult} from "../../../input/controls/controlChanges";
import {assignSwarmControl, resetSwarmControls} from "../../../input/controls/swarmControls";
import {activatedByRepeat, clickedEntity} from "./controlsInput";
import {SwarmSettingsMenuSystem} from "../settingsMenu";
import {ControlCapture} from "./controlCapture";
import {SwarmControlCell, SwarmControlRow, SwarmControlsAction, SwarmControlsButton, SwarmControlsMenu} from "./controlsComponents";
import {fitControlsList} from "./controlsFit";
import {moveControlsFocus} from "./controlsGrid";
import type {GridStep} from "./controlsGrid";
import {ControlsTexts} from "./controlsTexts";
import type {ControlCode} from "../../../input/controls/controlCodes";

const MENU_ROWS = {read: {menu: SwarmControlsMenu}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class SwarmControlsMenuSystem extends System {
    private _menus = this.createEntityQuery([SwarmControlsMenu]);
    private _rows = this.createEntityQuery([SwarmControlRow]);
    private _actions!: ProjectInputActions;
    private _texts!: ControlsTexts;
    private _capture!: ControlCapture;
    private _steps!: readonly (readonly [InputAction, GridStep])[];
    private _menuRoot: Entity = NULL_ENTITY;
    private _notice = "";
    private _refused: ControlCode | undefined = undefined;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmSettingsMenuSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._menus);
        this._actions = projectInputActionsOf(this.world);
        this._texts = new ControlsTexts(this.world);
        this._capture = new ControlCapture(this.world);
        this._steps = [
            [this._actions.navigateUp, {columns: 0, rows: -1}], [this._actions.navigateDown, {columns: 0, rows: 1}],
            [this._actions.navigateLeft, {columns: -1, rows: 0}], [this._actions.navigateRight, {columns: 1, rows: 0}],
        ];
    }

    onUpdate(): void {
        const found = this.openMenu();
        if (found === undefined) return;
        if (found.root !== this._menuRoot) this.adopt(found.root);
        this._capture.forgetReleasedKey();
        if (this._capture.target !== undefined) this.followCapture();
        else if (!this.followMenu()) return;
        fitControlsList(this.world, found.menu.panel, found.menu.rows, this._rows.enabledEntityCount());
        this._texts.refreshCells();
        this._texts.showNotice(found.menu.notice, this._notice);
    }

    private openMenu(): {readonly root: Entity, readonly menu: Readonly<SwarmControlsMenu>} | undefined {
        let root: Entity = NULL_ENTITY;
        this._menus.stream(MENU_ROWS, WITH_ENTITIES).consume(({entity}) => {
            root = entity;
        });
        const menu = this.world.entityManager.getComponent<SwarmControlsMenu>(root, SwarmControlsMenu);
        const closing = this.world.entityManager.getComponent<UiModal>(root, UiModal)?.closing === true;
        return menu === undefined || closing ? undefined : {root, menu};
    }

    private adopt(root: Entity): void {
        this._capture.end();
        this._menuRoot = root;
        this._notice = this._texts.idleText();
    }

    private followCapture(): void {
        const capture = this._capture, target = capture.target!;
        if (capture.wasDismissed() || this.actionOf(clickedEntity(this.world)) === SwarmControlsAction.CancelCapture) {
            capture.end();
            playUiNavigateSound(this.world);
            return;
        }
        const code = capture.pressedCode();
        const assignment = code === undefined ? undefined : assignSwarmControl(this.world, target.device, target.action, code);
        if (code === undefined || assignment === undefined || assignment.result === AssignmentResult.Reserved) {
            if (code !== undefined) this._refused = code;
            capture.showPrompt(this._texts.promptText(target, this._refused));
            return;
        }
        this._notice = this._texts.assignmentText(target, code, assignment);
        capture.end();
        playUiConfirmSound(this.world);
    }

    private followMenu(): boolean {
        const input = this.world.resources.get(Input);
        const chosen = input.actionPressed(this._actions.menuConfirm) ? this.world.resources.getOrCreate(UiFocus).focused : clickedEntity(this.world);
        if (input.actionPressed(this._actions.menuBack) || this.actionOf(chosen) === SwarmControlsAction.Back) {
            closeUiModal(this.world, this._menuRoot, WITHOUT_CANCEL);
            this._menuRoot = NULL_ENTITY;
            playUiConfirmSound(this.world);
            return false;
        }
        if (chosen !== NULL_ENTITY && !activatedByRepeat(input)) this.choose(chosen);
        else this.moveFocus(input);
        return true;
    }

    private choose(chosen: Entity): void {
        const cell = this.world.entityManager.getComponent<SwarmControlCell>(chosen, SwarmControlCell);
        if (cell !== undefined) {
            this._refused = undefined;
            this._capture.begin(this._texts.targetOf(cell));
        } else if (this.actionOf(chosen) === SwarmControlsAction.ResetControls) {
            resetSwarmControls(this.world);
            this._notice = this._texts.resetText();
        } else return;
        playUiConfirmSound(this.world);
    }

    private moveFocus(input: Input): void {
        for (const [action, step] of this._steps) {
            if (actionStepWithoutKeyDown(this.world, action) || this.steppedByKey(input, action)) moveControlsFocus(this.world, this._menuRoot, step);
        }
    }

    private steppedByKey(input: Input, action: InputAction): boolean {
        for (const event of input.events) if (event.type === "keyDown" && input.isActionEvent(event, action) && !this._capture.isHeldCapture(event.key)) return true;
        return false;
    }

    private actionOf(button: Entity): SwarmControlsAction | undefined {
        return enabledMenuButtonOf(this.world, button, SwarmControlsButton)?.action;
    }
}
