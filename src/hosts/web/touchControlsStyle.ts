import {HALF} from "../../engine/math/units";
import {PAGE_NOTICE_CLASSES, PAGE_NOTICE_STYLE_SHEET, SAFE_TOP, SAFE_LEFT, SAFE_RIGHT, SAFE_BOTTOM} from "./pageNotice";
import {
    BUTTON_MAX_PX,
    BUTTON_MIN_PX,
    BUTTON_VIEWPORT_PERCENT,
    GAP_MAX_PX,
    GAP_MIN_PX,
    GAP_VIEWPORT_PERCENT,
    LEVER_LENGTH_FRACTION_OF_STICK,
    MAIN_BUTTON_FRACTION_OF_STICK,
    OVERLAY_BUTTONS_PER_ROW,
    STICK_MAX_PX,
    STICK_MIN_PX,
    STICK_VIEWPORT_PERCENT,
} from "./touchControlsSizes";

export const TOUCH_CONTROLS_CLASSES = {
    root: "jsengine-touch-controls",
    columns: "jsengine-touch-columns",
    band: "jsengine-touch-band",
    stick: "jsengine-touch-stick",
    stickZone: "jsengine-touch-stick-zone",
    lever: "jsengine-touch-lever",
    leftLever: "jsengine-touch-lever-left",
    rightLever: "jsengine-touch-lever-right",
    leverZone: "jsengine-touch-lever-zone",
    buttonsAboveLever: "jsengine-touch-buttons-above-lever",
    leftStickZone: "jsengine-touch-stick-zone-left",
    rightStickZone: "jsengine-touch-stick-zone-right",
    leftStick: "jsengine-touch-stick-left",
    rightStick: "jsengine-touch-stick-right",
    knob: "jsengine-touch-knob",
    stickLabel: "jsengine-touch-stick-label",
    buttons: "jsengine-touch-buttons",
    buttonsAboveStick: "jsengine-touch-buttons-above-stick",
    button: "jsengine-touch-button",
    pauseButton: "jsengine-touch-pause-button",
    mainButton: "jsengine-touch-main-button",
    pressed: "jsengine-touch-pressed",
    tilt: "jsengine-touch-tilt",
    tiltAboveStick: "jsengine-touch-tilt-above-stick",
    tiltOn: "jsengine-touch-tilt-on",
    tiltUnavailable: "jsengine-touch-tilt-unavailable",
    tiltSteering: "jsengine-touch-tilt-steering",
    wideReach: "jsengine-touch-wide-reach",
    concealed: "jsengine-touch-concealed",
    ...PAGE_NOTICE_CLASSES,
} as const;

const KNOB_DIAMETER_FRACTION = 0.44;

const OVERLAY_Z_INDEX = 5;
const LEVER_WIDTH_FRACTION_OF_STICK = 0.62;
const LABEL_MIN_PX = 9;
const LABEL_VIEWPORT_PERCENT = 2.6;
const LABEL_MAX_PX = 13;
const STICK_LABEL_TOP_PERCENT = 8;
const BORDER_PX = 2;
const WIDE_ZONE_WIDTH_PERCENT = 50;
const WIDE_ZONE_HEIGHT_PERCENT = 70;
const WIDE_RIGHT_STICK_REACH = 1.6;
const EDGE = "rgba(255, 255, 255, 0.75)";
const FILL = "rgba(20, 24, 32, 0.28)";
const KNOB_FILL = "rgba(255, 255, 255, 0.6)";
const DARK_RIM = "0 0 0 1.5px rgba(0, 0, 0, 0.55)";
const DARK_RIMS = `${DARK_RIM}, inset ${DARK_RIM}`;
const TEXT_RIM = "0 0 3px rgba(0, 0, 0, 0.9), 0 1px 2px rgba(0, 0, 0, 0.8)";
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
    rightColumn: "--jsengine-touch-right-column",
} as const;

const STICK_SIZE = TOUCH_CONTROLS_SIZE_PROPERTIES.stick;
const BUTTON_SIZE = TOUCH_CONTROLS_SIZE_PROPERTIES.button;
const GAP = TOUCH_CONTROLS_SIZE_PROPERTIES.gap;
const COLUMN = TOUCH_CONTROLS_SIZE_PROPERTIES.column;
const RIGHT_COLUMN = TOUCH_CONTROLS_SIZE_PROPERTIES.rightColumn;

function clampedViewportSize(minPx: number, viewportPercent: number, maxPx: number): string {
    return `clamp(${minPx}px, ${viewportPercent}vmin, ${maxPx}px)`;
}

const KNOB_SIZE = `calc(var(${STICK_SIZE}) * ${KNOB_DIAMETER_FRACTION})`;
const KNOB_OFFSET = `calc(var(${STICK_SIZE}) * ${-KNOB_DIAMETER_FRACTION * HALF})`;
const LEVER_LENGTH = `var(${STICK_SIZE}) * ${LEVER_LENGTH_FRACTION_OF_STICK}`;
const LEVER_WIDTH = `var(${STICK_SIZE}) * ${LEVER_WIDTH_FRACTION_OF_STICK}`;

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
.${TOUCH_CONTROLS_CLASSES.stickZone} {
    position: absolute;
    bottom: 0;
    height: calc(var(${STICK_SIZE}) + 2 * var(${GAP}) + ${SAFE_BOTTOM});
    pointer-events: auto;
    touch-action: none;
}
.${TOUCH_CONTROLS_CLASSES.leverZone} {
    height: calc(${LEVER_LENGTH} + 2 * var(${GAP}) + ${SAFE_BOTTOM});
}
.${TOUCH_CONTROLS_CLASSES.leftStickZone} {
    left: 0;
    width: calc(var(${STICK_SIZE}) + 2 * var(${GAP}) + ${SAFE_LEFT});
}
.${TOUCH_CONTROLS_CLASSES.rightStickZone} {
    right: 0;
    width: calc(var(${STICK_SIZE}) + 2 * var(${GAP}) + ${SAFE_RIGHT});
}
.${TOUCH_CONTROLS_CLASSES.wideReach} .${TOUCH_CONTROLS_CLASSES.leftStickZone} {
    width: ${WIDE_ZONE_WIDTH_PERCENT}%;
    height: ${WIDE_ZONE_HEIGHT_PERCENT}%;
}
.${TOUCH_CONTROLS_CLASSES.wideReach} .${TOUCH_CONTROLS_CLASSES.rightStickZone} {
    width: calc(var(${STICK_SIZE}) * ${WIDE_RIGHT_STICK_REACH} + 2 * var(${GAP}) + ${SAFE_RIGHT});
}
.${TOUCH_CONTROLS_CLASSES.wideReach} .${TOUCH_CONTROLS_CLASSES.leverZone} {
    width: ${WIDE_ZONE_WIDTH_PERCENT}%;
    height: ${WIDE_ZONE_HEIGHT_PERCENT}%;
}
.${TOUCH_CONTROLS_CLASSES.columns} .${TOUCH_CONTROLS_CLASSES.stickZone} {
    height: 100%;
}
.${TOUCH_CONTROLS_CLASSES.columns} .${TOUCH_CONTROLS_CLASSES.leftStickZone} {
    width: var(${COLUMN});
}
.${TOUCH_CONTROLS_CLASSES.columns} .${TOUCH_CONTROLS_CLASSES.rightStickZone} {
    width: var(${RIGHT_COLUMN});
}
.${TOUCH_CONTROLS_CLASSES.band} .${TOUCH_CONTROLS_CLASSES.stickZone} {
    width: 50%;
}
.${TOUCH_CONTROLS_CLASSES.stick}, .${TOUCH_CONTROLS_CLASSES.lever}, .${TOUCH_CONTROLS_CLASSES.button} {
    box-sizing: border-box;
    touch-action: none;
    border: ${BORDER_PX}px solid ${EDGE};
    box-shadow: ${DARK_RIMS};
    border-radius: 50%;
    background: ${FILL};
}
.${TOUCH_CONTROLS_CLASSES.stick} {
    position: absolute;
    bottom: calc(var(${GAP}) + ${SAFE_BOTTOM});
    width: var(${STICK_SIZE});
    height: var(${STICK_SIZE});
    pointer-events: none;
}
.${TOUCH_CONTROLS_CLASSES.lever} {
    position: absolute;
    bottom: calc(var(${GAP}) + ${SAFE_BOTTOM});
    width: calc(${LEVER_WIDTH});
    height: calc(${LEVER_LENGTH});
    border-radius: ${PILL_RADIUS_PX}px;
    pointer-events: none;
}
.${TOUCH_CONTROLS_CLASSES.leftLever} {
    left: calc(var(${GAP}) + ${SAFE_LEFT} + (var(${STICK_SIZE}) - ${LEVER_WIDTH}) / 2);
}
.${TOUCH_CONTROLS_CLASSES.rightLever} {
    right: calc(var(${GAP}) + ${SAFE_RIGHT} + (var(${STICK_SIZE}) - ${LEVER_WIDTH}) / 2);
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
    width: ${KNOB_SIZE};
    height: ${KNOB_SIZE};
    margin: ${KNOB_OFFSET} 0 0 ${KNOB_OFFSET};
    border-radius: 50%;
    background: ${KNOB_FILL};
    box-shadow: ${DARK_RIM};
    pointer-events: none;
}
.${TOUCH_CONTROLS_CLASSES.root}.${TOUCH_CONTROLS_CLASSES.concealed},
.${TOUCH_CONTROLS_CLASSES.tiltSteering} .${TOUCH_CONTROLS_CLASSES.leftStick},
.${TOUCH_CONTROLS_CLASSES.tiltSteering} .${TOUCH_CONTROLS_CLASSES.leftStickZone},
.${TOUCH_CONTROLS_CLASSES.tiltSteering} .${TOUCH_CONTROLS_CLASSES.lever},
.${TOUCH_CONTROLS_CLASSES.tiltSteering} .${TOUCH_CONTROLS_CLASSES.leverZone} {
    display: none;
}
${PAGE_NOTICE_STYLE_SHEET}.${TOUCH_CONTROLS_CLASSES.stickLabel} {
    position: absolute;
    top: ${STICK_LABEL_TOP_PERCENT}%;
    left: 0;
    right: 0;
    color: rgba(255, 255, 255, 0.95);
    text-shadow: ${TEXT_RIM};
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
.${TOUCH_CONTROLS_CLASSES.buttonsAboveLever} {
    bottom: calc(${LEVER_LENGTH} + 2 * var(${GAP}) + ${SAFE_BOTTOM});
}
.${TOUCH_CONTROLS_CLASSES.button} {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: var(${BUTTON_SIZE});
    height: var(${BUTTON_SIZE});
    pointer-events: auto;
    color: #fff;
    text-shadow: ${TEXT_RIM};
    font: 600 ${clampedViewportSize(LABEL_MIN_PX, LABEL_VIEWPORT_PERCENT, LABEL_MAX_PX)} / 1 system-ui, -apple-system, "Segoe UI", sans-serif;
    letter-spacing: 0.02em;
    white-space: nowrap;
}
.${TOUCH_CONTROLS_CLASSES.button}::after {
    content: "";
    position: absolute;
    inset: calc(var(${GAP}) / -2);
    border-radius: 50%;
}
.${TOUCH_CONTROLS_CLASSES.mainButton} {
    width: calc(var(${STICK_SIZE}) * ${MAIN_BUTTON_FRACTION_OF_STICK});
    height: calc(var(${STICK_SIZE}) * ${MAIN_BUTTON_FRACTION_OF_STICK});
}
.${TOUCH_CONTROLS_CLASSES.pauseButton} {
    position: absolute;
    top: calc(var(${GAP}) + ${SAFE_TOP});
    right: calc(var(${GAP}) + ${SAFE_RIGHT});
}
.${TOUCH_CONTROLS_CLASSES.tilt} {
    position: absolute;
    left: calc((100% + ${SAFE_LEFT} - ${SAFE_RIGHT}) / 2);
    bottom: calc(var(${GAP}) + ${SAFE_BOTTOM});
    transform: translateX(-50%);
    box-sizing: border-box;
    display: flex;
    align-items: center;
    height: calc(var(${BUTTON_SIZE}) * ${TILT_HEIGHT_FRACTION_OF_BUTTON});
    padding: 0 ${TILT_PADDING_EM}em;
    border: ${BORDER_PX}px solid ${EDGE};
    box-shadow: ${DARK_RIMS};
    border-radius: ${PILL_RADIUS_PX}px;
    background: ${FILL};
    color: #fff;
    text-shadow: ${TEXT_RIM};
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
.${TOUCH_CONTROLS_CLASSES.tiltAboveStick} .${TOUCH_CONTROLS_CLASSES.tilt} {
    left: calc(var(${GAP}) + ${SAFE_LEFT} + var(${STICK_SIZE}) / 2);
    bottom: calc(var(${STICK_SIZE}) + 2 * var(${GAP}) + ${SAFE_BOTTOM});
}
.${TOUCH_CONTROLS_CLASSES.columns} .${TOUCH_CONTROLS_CLASSES.leftLever} {
    left: calc((var(${COLUMN}) + ${SAFE_LEFT} - ${LEVER_WIDTH}) / 2);
}
.${TOUCH_CONTROLS_CLASSES.columns} .${TOUCH_CONTROLS_CLASSES.rightLever} {
    right: calc((var(${RIGHT_COLUMN}) + ${SAFE_RIGHT} - ${LEVER_WIDTH}) / 2);
}
.${TOUCH_CONTROLS_CLASSES.columns} .${TOUCH_CONTROLS_CLASSES.leftStick} {
    left: calc((var(${COLUMN}) + ${SAFE_LEFT} - var(${STICK_SIZE})) / 2);
}
.${TOUCH_CONTROLS_CLASSES.columns} .${TOUCH_CONTROLS_CLASSES.rightStick} {
    right: calc((var(${RIGHT_COLUMN}) + ${SAFE_RIGHT} - var(${STICK_SIZE})) / 2);
}
.${TOUCH_CONTROLS_CLASSES.columns} .${TOUCH_CONTROLS_CLASSES.buttons} {
    right: ${SAFE_RIGHT};
    width: calc(var(${RIGHT_COLUMN}) - ${SAFE_RIGHT});
    max-width: none;
    justify-content: center;
}
.${TOUCH_CONTROLS_CLASSES.columns} .${TOUCH_CONTROLS_CLASSES.tilt} {
    left: calc((var(${COLUMN}) + ${SAFE_LEFT}) / 2);
    top: calc(var(${GAP}) + ${SAFE_TOP});
    bottom: auto;
}
.${TOUCH_CONTROLS_CLASSES.columns} .${TOUCH_CONTROLS_CLASSES.pauseButton} {
    right: calc((var(${RIGHT_COLUMN}) + ${SAFE_RIGHT} - var(${BUTTON_SIZE})) / 2);
}
.${TOUCH_CONTROLS_CLASSES.band} .${TOUCH_CONTROLS_CLASSES.pauseButton} {
    top: auto;
    right: calc((100% + ${SAFE_RIGHT} - ${SAFE_LEFT} - var(${BUTTON_SIZE})) / 2);
    bottom: calc(var(${BUTTON_SIZE}) * ${TILT_HEIGHT_FRACTION_OF_BUTTON} + 2 * var(${GAP}) + ${SAFE_BOTTOM});
}
`;
