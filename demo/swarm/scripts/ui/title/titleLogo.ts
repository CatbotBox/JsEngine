import {commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb, SCREEN_UNIT_HEIGHT_PER_WIDTH, WHITE_RGB} from "@jsengine/engine/rendering";
import {SpriteImage} from "@jsengine/engine/rendering/2d";
import {Children} from "@jsengine/engine/translation";
import {COLUMN_METRICS, UiImage, UiLayout, UiText, uiTextMetricsOf} from "@jsengine/engine/ui";
import {SwarmTitleLogo} from "./titleComponents";
import {SwarmConfig} from "../../../generated/config";
import type {LogoLetter, TitleLogo} from "../../../generated/config";
import {SwarmArena} from "../../arena/arena";

const NO_ROWS = 0;
const UNSHOWN_STEP = -1;
const LINE_SEPARATOR = "\n";
const NO_TEXT = "";
const NO_CHILDREN: readonly Entity[] = [];
const WITH_ENTITIES = {includeEntity: true} as const;
const LOGO_ROWS = {read: {logo: SwarmTitleLogo}};
const LOGO_BLOCK = "█";
const LOGO_BLOCK_COLORS: Readonly<Record<string, number>> = {[LOGO_BLOCK]: WHITE_RGB};

export function screenRowsOf(world: World, uiScale: number): number {
    const view = world.resources.tryGet(SwarmArena)?.view;
    return view === undefined ? NO_ROWS : view.heightUnits / SCREEN_UNIT_HEIGHT_PER_WIDTH / uiScale;
}

function logoLetterText(logo: TitleLogo, letter: number, full: boolean): string {
    const shape = logo.letters[letter];
    if (shape === undefined) return NO_TEXT;
    return full ? shape.lines.join(LINE_SEPARATOR) : shape.compact;
}

function logoLetterImage(shape: LogoLetter): SpriteImage {
    const rows = shape.lines.flatMap(line => Array.from({length: SCREEN_UNIT_HEIGHT_PER_WIDTH}, () => line));
    return SpriteImage.fromPattern(rows, LOGO_BLOCK_COLORS);
}

function drawsTextInColumns(world: World): boolean {
    return uiTextMetricsOf(world) === COLUMN_METRICS;
}

function sweepColorIndex(step: number, letter: number, colors: number): number {
    return ((step - letter) % colors + colors) % colors;
}

export class TitleLogoSystem extends System {
    private _logos = this.createEntityQuery([SwarmTitleLogo]);
    private _logo: Entity = NULL_ENTITY;
    private _shownLogo: Entity = NULL_ENTITY;
    private _shownFull: boolean | undefined;
    private _shownImages: boolean | undefined;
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
        const images = full && !drawsTextInColumns(this.world);
        if (this._logo !== this._shownLogo || full !== this._shownFull || images !== this._shownImages || letters.length !== this._shownLetters) {
            this._shownLogo = this._logo;
            this._shownFull = full;
            this._shownImages = images;
            this._shownLetters = letters.length;
            this._shownStep = UNSHOWN_STEP;
            this.shapeLetters(logo, letters, full, images);
        }
        this._sweepMs += this.world.time.deltaTimeMs;
        const step = logo.sweepStepMs > 0 ? Math.floor(this._sweepMs / logo.sweepStepMs) : 0;
        if (step === this._shownStep || logo.sweepColors.length === 0) return;
        this._shownStep = step;
        const entities = this.world.entityManager;
        let everyImageTinted = true;
        for (let letter = 0; letter < letters.length; letter++) {
            const text = entities.getComponent<UiText>(letters[letter], UiText);
            const color = logo.sweepColors[sweepColorIndex(step, letter, logo.sweepColors.length)];
            if (text !== undefined && text.foreground !== color) text.foreground = color;
            if (!this._shownImages) continue;
            const image = entities.getComponent<UiImage>(letters[letter], UiImage), rgb = resolveTextColorRgb(color, DEFAULT_TEXT_FOREGROUND_RGB);
            if (image === undefined) everyImageTinted = false;
            else if (image.tint !== rgb) image.tint = rgb;
        }
        if (!everyImageTinted) this._shownStep = UNSHOWN_STEP;
    }

    private shapeLetters(logo: TitleLogo, letters: readonly Entity[], full: boolean, images: boolean): void {
        const entities = this.world.entityManager;
        const layout = entities.getComponent<UiLayout>(this._logo, UiLayout), gap = full ? logo.fullGapColumns : logo.compactGapColumns;
        if (layout !== undefined && layout.gap !== gap) layout.gap = gap;
        for (let letter = 0; letter < letters.length; letter++) {
            const text = entities.getComponent<UiText>(letters[letter], UiText), shaped = images ? NO_TEXT : logoLetterText(logo, letter, full);
            if (text !== undefined && text.text !== shaped) text.text = shaped;
            this.showLetterImage(letters[letter], images ? logo.letters[letter] : undefined);
        }
    }

    private showLetterImage(letter: Entity, shapeOrNone: LogoLetter | undefined): void {
        const image = this.world.entityManager.getComponent<UiImage>(letter, UiImage);
        if (shapeOrNone === undefined) {
            if (image !== undefined) commandBufferOf(this.world).removeComponent(letter, UiImage);
            return;
        }
        const shaped = logoLetterImage(shapeOrNone);
        if (image !== undefined) image.image = shaped;
        else commandBufferOf(this.world).addComponent(letter, Object.assign(new UiImage(), {image: shaped}));
    }
}
