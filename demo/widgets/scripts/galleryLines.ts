import {Unchanged} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {FULL_TURN_RAD, HALF} from "@jsengine/engine/math";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH, TextColor} from "@jsengine/engine/rendering";
import {UiDock, UiRect} from "@jsengine/engine/ui";
import {UiLines} from "@jsengine/engine/ui/lines";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {GalleryDock, GalleryLines} from "./components";
import {LINES_PANEL, toggledGalleryPanel} from "./galleryDockLayout";
import {GallerySystem} from "./gallerySystem";

const DOCK_COMPONENTS = {read: {gallery: GalleryDock}, write: {dock: UiDock}};
const LINES_COMPONENTS = {read: {rect: UiRect}, write: {lines: UiLines}};
const SPOKES = 12;
const STAR_SHARE = 0.45;
const ZIGZAG_TEETH = 8;
const ZIGZAG_HEIGHT_UNITS = 2;
const TEETH_PER_PEAK = 2;
const WAVE_POINTS = 24;
const WAVE_TURNS = 2;
const WAVE_HEIGHT_SHARE = 0.25;
const THICK = 2;
const MARGIN_UNITS = 1;
const SPOKE_COLORS: readonly TextColor[] = [TextColor.BRIGHT_RED, TextColor.BRIGHT_YELLOW, TextColor.BRIGHT_GREEN, TextColor.BRIGHT_CYAN];

function polylineAlong(count: number, xAt: (index: number) => number, yAt: (index: number) => number): [number[], number[]] {
    const xs: number[] = [], ys: number[] = [];
    for (let index = 0; index <= count; index++) {
        xs.push(xAt(index));
        ys.push(yAt(index));
    }
    return [xs, ys];
}

export function drawGalleryLines(lines: UiLines, widthUnits: number, heightUnits: number): void {
    lines.clear();
    const left = MARGIN_UNITS, top = MARGIN_UNITS, right = widthUnits - MARGIN_UNITS, bottom = heightUnits - MARGIN_UNITS;
    if (right <= left || bottom <= top) return;
    lines.polyline([left, right, right, left, left], [top, top, bottom, bottom, top], TextColor.BRIGHT_BLACK);
    const starWidth = (right - left) * STAR_SHARE, starHeight = bottom - top - ZIGZAG_HEIGHT_UNITS - MARGIN_UNITS;
    const radius = Math.max(0, Math.min(starWidth, starHeight * SCREEN_UNIT_HEIGHT_PER_WIDTH) * HALF - MARGIN_UNITS);
    const centreX = left + starWidth * HALF, centreY = top + starHeight * HALF;
    for (let spoke = 0; spoke < SPOKES; spoke++) {
        const angle = spoke * FULL_TURN_RAD / SPOKES;
        lines.line(centreX, centreY, centreX + Math.cos(angle) * radius, centreY + Math.sin(angle) * radius / SCREEN_UNIT_HEIGHT_PER_WIDTH, SPOKE_COLORS[spoke % SPOKE_COLORS.length]);
    }
    const waveLeft = left + starWidth + MARGIN_UNITS, amplitude = starHeight * WAVE_HEIGHT_SHARE;
    const [waveX, waveY] = polylineAlong(WAVE_POINTS, point => waveLeft + (right - waveLeft) * point / WAVE_POINTS, point => centreY + Math.sin(point * WAVE_TURNS * FULL_TURN_RAD / WAVE_POINTS) * amplitude);
    lines.polyline(waveX, waveY, TextColor.BRIGHT_MAGENTA, THICK);
    const [zigzagX, zigzagY] = polylineAlong(ZIGZAG_TEETH, tooth => left + (right - left) * tooth / ZIGZAG_TEETH, tooth => tooth % TEETH_PER_PEAK === 0 ? bottom : bottom - ZIGZAG_HEIGHT_UNITS);
    lines.polyline(zigzagX, zigzagY, TextColor.BRIGHT_BLUE);
}

export class GalleryLinesSystem extends GallerySystem {
    private readonly _panels = this.createEntityQuery([GalleryLines, UiLines, UiRect]);
    private readonly _docks = this.createEntityQuery([GalleryDock, UiDock]);
    private _actions!: ProjectInputActions;
    private _drawnWidth = 0;
    private _drawnHeight = 0;

    protected onCreate(): void {
        this.requireAnyForUpdate(this._panels);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (this.world.resources.getOrCreate(Input).actionPressed(this._actions.lines)) {
            this._docks.stream(DOCK_COMPONENTS).consume(({dock}) => {
                dock.layout = toggledGalleryPanel(dock.layout, LINES_PANEL);
            });
        }
        this._panels.stream(LINES_COMPONENTS).consume(({rect, lines}) => {
            if (rect.width === this._drawnWidth && rect.height === this._drawnHeight && lines.count > 0) return Unchanged;
            this._drawnWidth = rect.width;
            this._drawnHeight = rect.height;
            drawGalleryLines(lines, rect.width, rect.height);
            return undefined;
        });
    }
}
