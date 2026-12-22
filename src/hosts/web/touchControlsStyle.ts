import {HALF} from "../../engine/math/units";
import {
    BUTTON_MAX_PX,
    BUTTON_MIN_PX,
    BUTTON_VIEWPORT_PERCENT,
    GAP_MAX_PX,
    GAP_MIN_PX,
    GAP_VIEWPORT_PERCENT,
    OVERLAY_BUTTONS_PER_ROW,
    STICK_MAX_PX,
    STICK_MIN_PX,
    STICK_VIEWPORT_PERCENT,
} from "./touchControlsSizes";

export const TOUCH_CONTROLS_CLASSES = {
    root: "jsengine-touch-controls",
    columns: "jsengine-touch-columns",
    stick: "jsengine-touch-stick",
    leftStick: "jsengine-touch-stick-left",
    rightStick: "jsengine-touch-stick-right",
    knob: "jsengine-touch-knob",
    stickLabel: "jsengine-touch-stick-label",
    buttons: "jsengine-touch-buttons",
    buttonsAboveStick: "jsengine-touch-buttons-above-stick",
    button: "jsengine-touch-button",
    pressed: "jsengine-touch-pressed",
    tilt: "jsengine-touch-tilt",
    tiltOn: "jsengine-touch-tilt-on",
    tiltUnavailable: "jsengine-touch-tilt-unavailable",
} as const;

export const KNOB_DIAMETER_FRACTION = 0.44;

const OVERLAY_Z_INDEX = 5;
const LABEL_MIN_PX = 9;
const LABEL_VIEWPORT_PERCENT = 2.6;
const LABEL_MAX_PX = 13;
const STICK_LABEL_TOP_PERCENT = 8;
const BORDER_PX = 2;
const PERCENT = 100;
const TILT_HEIGHT_FRACTION_OF_BUTTON = 0.7;
const TILT_PADDING_EM = 1.2;
const UNAVAILABLE_OPACITY = 0.35;
const PILL_RADIUS_PX = 999;

export const TOUCH_CONTROLS_SIZE_PROPERTIES = {
    stick: "--jsengine-touch-stick-size",
    button: "--jsengine-touch-button-size",
    gap: "--jsengine-touch-gap",
    column: "--jsengine-touch-column",
} as const;

const STICK_SIZE = TOUCH_CONTROLS_SIZE_PROPERTIES.stick;
const BUTTON_SIZE = TOUCH_CONTROLS_SIZE_PROPERTIES.button;
const GAP = TOUCH_CONTROLS_SIZE_PROPERTIES.gap;
const COLUMN = TOUCH_CONTROLS_SIZE_PROPERTIES.column;
const SAFE_LEFT = "env(safe-area-inset-left, 0px)";
const SAFE_RIGHT = "env(safe-area-inset-right, 0px)";
const SAFE_BOTTOM = "env(safe-area-inset-bottom, 0px)";

function clampedViewportSize(minPx: number, viewportPercent: number, maxPx: number): string {
    return `clamp(${minPx}px, ${viewportPercent}vmin, ${maxPx}px)`;
}

const KNOB_PERCENT = KNOB_DIAMETER_FRACTION * PERCENT;
const KNOB_OFFSET_PERCENT = -KNOB_PERCENT * HALF;

export const TOUCH_CONTROLS_STYLE_SHEET = `
.${TOUCH_CONTROLS_CLASSES.root} {
    position: fixed;
    z-index: ${OVERLAY_Z_INDEX};
    pointer-events: none;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
    ${STICK_SIZE}: ${clampedViewportSize(STICK_MIN_PX, STICK_VIEWPORT_PERCENT, STICK_MAX_PX)};
    ${BUTTON_SIZE}: ${clampedViewportSize(BUTTON_MIN_PX, BUTTON_VIEWPORT_PERCENT, BUTTON_MAX_PX)};
    ${GAP}: ${clampedViewportSize(GAP_MIN_PX, GAP_VIEWPORT_PERCENT, GAP_MAX_PX)};
}
.${TOUCH_CONTROLS_CLASSES.stick}, .${TOUCH_CONTROLS_CLASSES.button} {
    box-sizing: border-box;
    pointer-events: auto;
    touch-action: none;
    border: ${BORDER_PX}px solid rgba(255, 255, 255, 0.5);
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.12);
}
.${TOUCH_CONTROLS_CLASSES.stick} {
    position: absolute;
    bottom: calc(var(${GAP}) + ${SAFE_BOTTOM});
    width: var(${STICK_SIZE});
    height: var(${STICK_SIZE});
}
.${TOUCH_CONTROLS_CLASSES.leftStick} {
    left: calc(var(${GAP}) + ${SAFE_LEFT});
}
.${TOUCH_CONTROLS_CLASSES.rightStick} {
    right: calc(var(${GAP}) + ${SAFE_RIGHT});
}
.${TOUCH_CONTROLS_CLASSES.knob} {
    position: absolute;
    left: 50%;
    top: 50%;
    width: ${KNOB_PERCENT}%;
    height: ${KNOB_PERCENT}%;
    margin: ${KNOB_OFFSET_PERCENT}% 0 0 ${KNOB_OFFSET_PERCENT}%;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.45);
    pointer-events: none;
}
.${TOUCH_CONTROLS_CLASSES.stickLabel} {
    position: absolute;
    top: ${STICK_LABEL_TOP_PERCENT}%;
    left: 0;
    right: 0;
    color: rgba(255, 255, 255, 0.8);
    font: 600 ${clampedViewportSize(LABEL_MIN_PX, LABEL_VIEWPORT_PERCENT, LABEL_MAX_PX)} / 1 system-ui, -apple-system, "Segoe UI", sans-serif;
    letter-spacing: 0.08em;
    text-align: center;
    pointer-events: none;
}
.${TOUCH_CONTROLS_CLASSES.buttons} {
    position: absolute;
    right: calc(var(${GAP}) + ${SAFE_RIGHT});
    bottom: calc(var(${GAP}) + ${SAFE_BOTTOM});
    display: flex;
    flex-direction: row-reverse;
    flex-wrap: wrap-reverse;
    gap: var(${GAP});
    max-width: calc(${OVERLAY_BUTTONS_PER_ROW} * var(${BUTTON_SIZE}) + ${OVERLAY_BUTTONS_PER_ROW - 1} * var(${GAP}));
    pointer-events: none;
}
.${TOUCH_CONTROLS_CLASSES.buttonsAboveStick} {
    bottom: calc(var(${STICK_SIZE}) + 2 * var(${GAP}) + ${SAFE_BOTTOM});
}
.${TOUCH_CONTROLS_CLASSES.button} {
    display: flex;
    align-items: center;
    justify-content: center;
    width: var(${BUTTON_SIZE});
    height: var(${BUTTON_SIZE});
    overflow: hidden;
    color: #fff;
    font: 600 ${clampedViewportSize(LABEL_MIN_PX, LABEL_VIEWPORT_PERCENT, LABEL_MAX_PX)} / 1 system-ui, -apple-system, "Segoe UI", sans-serif;
    letter-spacing: 0.02em;
    white-space: nowrap;
}
.${TOUCH_CONTROLS_CLASSES.tilt} {
    position: absolute;
    left: 50%;
    bottom: calc(var(${GAP}) + ${SAFE_BOTTOM});
    transform: translateX(-50%);
    box-sizing: border-box;
    display: flex;
    align-items: center;
    height: calc(var(${BUTTON_SIZE}) * ${TILT_HEIGHT_FRACTION_OF_BUTTON});
    padding: 0 ${TILT_PADDING_EM}em;
    border: ${BORDER_PX}px solid rgba(255, 255, 255, 0.5);
    border-radius: ${PILL_RADIUS_PX}px;
    background: rgba(255, 255, 255, 0.12);
    color: #fff;
    font: 600 ${clampedViewportSize(LABEL_MIN_PX, LABEL_VIEWPORT_PERCENT, LABEL_MAX_PX)} / 1 system-ui, -apple-system, "Segoe UI", sans-serif;
    letter-spacing: 0.08em;
    pointer-events: auto;
    touch-action: none;
}
.${TOUCH_CONTROLS_CLASSES.tilt}.${TOUCH_CONTROLS_CLASSES.tiltOn} {
    background: rgba(255, 255, 255, 0.45);
}
.${TOUCH_CONTROLS_CLASSES.tilt}.${TOUCH_CONTROLS_CLASSES.tiltUnavailable} {
    opacity: ${UNAVAILABLE_OPACITY};
    text-decoration: line-through;
}
.${TOUCH_CONTROLS_CLASSES.button}.${TOUCH_CONTROLS_CLASSES.pressed} {
    background: rgba(255, 255, 255, 0.45);
}
.${TOUCH_CONTROLS_CLASSES.columns} .${TOUCH_CONTROLS_CLASSES.leftStick} {
    left: calc((var(${COLUMN}) - var(${STICK_SIZE})) / 2);
}
.${TOUCH_CONTROLS_CLASSES.columns} .${TOUCH_CONTROLS_CLASSES.rightStick} {
    right: calc((var(${COLUMN}) - var(${STICK_SIZE})) / 2);
}
.${TOUCH_CONTROLS_CLASSES.columns} .${TOUCH_CONTROLS_CLASSES.buttons} {
    right: 0;
    width: var(${COLUMN});
    max-width: none;
    justify-content: center;
}
.${TOUCH_CONTROLS_CLASSES.columns} .${TOUCH_CONTROLS_CLASSES.tilt} {
    left: calc(var(${COLUMN}) / 2);
    top: var(${GAP});
    bottom: auto;
}
`;
