import {NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "@jsengine/engine/rendering";
import {Children} from "@jsengine/engine/translation";
import {UiLayout, UiText} from "@jsengine/engine/ui";
import {SwarmTitleLogo} from "./titleComponents";
import {SwarmConfig} from "../../../generated/config";
import type {TitleLogo} from "../../../generated/config";
import {SwarmArena} from "../../arena/arena";

const NO_ROWS = 0;
const UNSHOWN_STEP = -1;
const LINE_SEPARATOR = "\n";
const NO_TEXT = "";
const NO_CHILDREN: readonly Entity[] = [];
const WITH_ENTITIES = {includeEntity: true} as const;
const LOGO_ROWS = {read: {logo: SwarmTitleLogo}};

export function screenRowsOf(world: World, uiScale: number): number {
    const view = world.resources.tryGet(SwarmArena)?.view;
    return view === undefined ? NO_ROWS : view.heightUnits / SCREEN_UNIT_HEIGHT_PER_WIDTH / uiScale;
}

function logoLetterText(logo: TitleLogo, letter: number, full: boolean): string {
    const shape = logo.letters[letter];
    if (shape === undefined) return NO_TEXT;
    return full ? shape.lines.join(LINE_SEPARATOR) : shape.compact;
}

function sweepColorIndex(step: number, letter: number, colors: number): number {
    return ((step - letter) % colors + colors) % colors;
}

export class TitleLogoSystem extends System {
    private _logos = this.createEntityQuery([SwarmTitleLogo]);
    private _logo: Entity = NULL_ENTITY;
    private _shownLogo: Entity = NULL_ENTITY;
    private _shownFull: boolean | undefined;
    private _shownLetters = NO_CHILDREN.length;
    private _shownStep = UNSHOWN_STEP;
    private _sweepMs = 0;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._logos);
    }

    onUpdate(): void {
        this._logo = NULL_ENTITY;
        this._logos.stream(LOGO_ROWS, WITH_ENTITIES).consume(({entity}) => {
            if (this._logo === NULL_ENTITY) this._logo = entity;
        });
        const config = this.world.resources.get(SwarmConfig), logo = config.hud.logo;
        const letters = this.world.entityManager.getComponent<Children>(this._logo, Children)?.children ?? NO_CHILDREN;
        const full = screenRowsOf(this.world, config.uiScale) >= logo.fullScreenRows;
        if (this._logo !== this._shownLogo || full !== this._shownFull || letters.length !== this._shownLetters) {
            this._shownLogo = this._logo;
            this._shownFull = full;
            this._shownLetters = letters.length;
            this._shownStep = UNSHOWN_STEP;
            this.shapeLetters(logo, letters, full);
        }
        this._sweepMs += this.world.time.deltaTimeMs;
        const step = logo.sweepStepMs > 0 ? Math.floor(this._sweepMs / logo.sweepStepMs) : 0;
        if (step === this._shownStep || logo.sweepColors.length === 0) return;
        this._shownStep = step;
        for (let letter = 0; letter < letters.length; letter++) {
            const text = this.world.entityManager.getComponent<UiText>(letters[letter], UiText);
            const color = logo.sweepColors[sweepColorIndex(step, letter, logo.sweepColors.length)];
            if (text !== undefined && text.foreground !== color) text.foreground = color;
        }
    }

    private shapeLetters(logo: TitleLogo, letters: readonly Entity[], full: boolean): void {
        const entities = this.world.entityManager;
        const layout = entities.getComponent<UiLayout>(this._logo, UiLayout), gap = full ? logo.fullGapColumns : logo.compactGapColumns;
        if (layout !== undefined && layout.gap !== gap) layout.gap = gap;
        for (let letter = 0; letter < letters.length; letter++) {
            const text = entities.getComponent<UiText>(letters[letter], UiText), shaped = logoLetterText(logo, letter, full);
            if (text !== undefined && text.text !== shaped) text.text = shaped;
        }
    }
}
