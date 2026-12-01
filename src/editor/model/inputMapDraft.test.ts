import {describe, expect, test} from "../../engine/testing/harness";
import {DEFAULT_GAMEPAD_AXIS_THRESHOLD} from "../../engine/input/inputMap";
import {Key} from "../../engine/input/key";
import {parseDataAssetDocumentWithSchema} from "../../engine/scene/dataAssetSchemaDocument";
import {
    bindingOfCapturedKey,
    bindingOfPadAxis,
    bindingOfPadButton,
    bindingText,
    CAPTURE_AXIS_DEFLECTION,
    EMPTY_INPUT_MAP,
    INPUT_BUTTON_NAMES,
    INPUT_KEY_NAMES,
    INPUT_PAD_BUTTON_NAMES,
    INPUT_PAD_STICK_CHOICES,
    inputMapProblems,
    inputMapText,
    isInputMapDirty,
    isModifierKey,
    NEW_ACTION_NAME,
    openInputMapDraft,
    padStickBinding,
    padStickText,
    sameBinding,
    uniqueActionName,
    withActionMoved,
    withActionRenamed,
    withBinding,
    withBindingThreshold,
    withNewAction,
    withoutAction,
    withoutBinding,
} from "./inputMapDraft";
import type {InputBinding, InputMapDraft} from "./inputMapDraft";

const INPUT_ASSET = `{
  "format": "jsengine-asset",
  "version": 1,
  "type": "InputMap",
  "fields": {
    "actions": [
      {
        "name": "moveUp",
        "keys": [
          "W",
          "Up"
        ],
        "chords": [],
        "buttons": [],
        "gamepadButtons": [],
        "gamepadAxes": []
      },
      {
        "name": "quit",
        "keys": [
          "Escape"
        ],
        "chords": [
          {
            "key": "C",
            "ctrl": true,
            "alt": false,
            "shift": false,
            "meta": false
          }
        ],
        "buttons": [
          "Right"
        ],
        "gamepadButtons": [
          "Start"
        ],
        "gamepadAxes": [
          {
            "axis": "LeftY",
            "direction": "Negative",
            "threshold": 0.75
          }
        ],
        "deadZone": 0.25
      }
    ]
  }
}
`;
const OLD_INPUT_ASSET = `{
  "format": "jsengine-asset",
  "version": 1,
  "type": "InputMap",
  "fields": {
    "actions": [
      {
        "name": "jump",
        "keys": [
          "Space"
        ],
        "chords": [],
        "buttons": []
      }
    ]
  }
}
`;
const NO_MODIFIERS = {ctrl: false, alt: false, shift: false, meta: false};
const NO_PAD_BINDINGS = {gamepadButtons: [], gamepadAxes: []};
const QUIT_PAD_BINDINGS = {gamepadButtons: ["Start"], gamepadAxes: [{axis: "LeftY", direction: "Negative", threshold: 0.75}]};

function opened(text: string = INPUT_ASSET): InputMapDraft {
    const opening = openInputMapDraft(text);
    if (!opening.ok) throw new Error(opening.problems.join("; "));
    return opening.draft;
}

function actionsOf(draft: InputMapDraft): unknown {
    return parseDataAssetDocumentWithSchema(inputMapText(draft)).fields.actions;
}

describe("input map drafts", () => {
    test("an untouched input map writes back byte for byte, unknown action fields included", () => {
        const draft = opened();
        expect(inputMapText(draft)).toBe(INPUT_ASSET);
        expect(isInputMapDirty(draft, draft)).toBe(false);
    });

    test("an input map with types and schema blocks keeps them on save", () => {
        const typed = {...JSON.parse(INPUT_ASSET), types: {Pad: {button: "string"}}, schema: {actions: [{name: "string"}]}};
        const saved = parseDataAssetDocumentWithSchema(inputMapText(withNewAction(opened(JSON.stringify(typed)))));
        expect([saved.types, saved.schema]).toEqual([typed.types, typed.schema]);
    });

    test("bindings read keys, then chords, then mouse buttons, then pad buttons and sticks, and print the way the Input Map shows them", () => {
        const quit = opened().actions[1];
        expect(quit.name).toBe("quit");
        expect(quit.bindings.map(bindingText)).toEqual(["Escape", "Ctrl+C", "Mouse Right", "Pad Start", "Pad LeftY- ≥ 0.75"]);
        expect(bindingText({kind: "gamepadAxis", axis: "RightX", direction: "Positive", threshold: 0.5})).toBe("Pad RightX+ ≥ 0.5");
        expect(INPUT_PAD_STICK_CHOICES.map(padStickText)).toEqual(["Pad LeftX+", "Pad LeftX-", "Pad LeftY+", "Pad LeftY-", "Pad RightX+", "Pad RightX-", "Pad RightY+", "Pad RightY-"]);
    });

    test("an input map saved before pads opens, and saves with empty pad lists", () => {
        const draft = opened(OLD_INPUT_ASSET);
        expect(draft.actions[0].bindings.map(bindingText)).toEqual(["Space"]);
        expect(isInputMapDirty(draft, draft)).toBe(false);
        expect(actionsOf(draft)).toEqual([{name: "jump", keys: ["Space"], chords: [], buttons: [], ...NO_PAD_BINDINGS}]);
    });

    test("pad buttons and sticks round-trip after the mouse buttons, unknown action fields kept", () => {
        let draft = withBinding(opened(), 0, {kind: "gamepadButton", button: "South"});
        draft = withBinding(draft, 0, padStickBinding({axis: "RightX", direction: "Positive"}));
        const text = inputMapText(draft);
        expect(actionsOf(draft)).toEqual([
            {name: "moveUp", keys: ["W", "Up"], chords: [], buttons: [], gamepadButtons: ["South"], gamepadAxes: [{axis: "RightX", direction: "Positive", threshold: DEFAULT_GAMEPAD_AXIS_THRESHOLD}]},
            {name: "quit", keys: ["Escape"], chords: [{key: "C", ctrl: true, alt: false, shift: false, meta: false}], buttons: ["Right"], ...QUIT_PAD_BINDINGS, deadZone: 0.25},
        ]);
        expect(inputMapText(opened(text))).toBe(text);
    });

    test("an axis binding's threshold changes in place, and only axis bindings take one", () => {
        const draft = opened();
        const changed = withBindingThreshold(draft, 1, 4, 0.3);
        expect(changed.actions[1].bindings.map(bindingText)).toEqual(["Escape", "Ctrl+C", "Mouse Right", "Pad Start", "Pad LeftY- ≥ 0.3"]);
        expect(withBindingThreshold(draft, 1, 3, 0.3)).toBe(draft);
        expect(withBindingThreshold(draft, 1, 4, 0.75)).toBe(draft);
        expect(withBindingThreshold(draft, 5, 0, 0.3)).toBe(draft);
        const outOfRange = withBindingThreshold(draft, 1, 4, 1.5);
        expect(inputMapProblems(outOfRange).get(1)).toEqual(["Pad LeftY- needs a threshold from 0 to 1"]);
    });

    test("a pad stick already bound in the same direction is not added again, whatever its threshold", () => {
        const draft = opened();
        expect(withBinding(draft, 1, {kind: "gamepadAxis", axis: "LeftY", direction: "Negative", threshold: 0.2})).toBe(draft);
        expect(withBinding(draft, 1, {kind: "gamepadButton", button: "Start"})).toBe(draft);
        const opposite = withBinding(draft, 1, {kind: "gamepadAxis", axis: "LeftY", direction: "Positive", threshold: 0.75});
        expect(opposite.actions[1].bindings.length).toBe(6);
        expect(sameBinding({kind: "gamepadButton", button: "Left"} as InputBinding, {kind: "button", button: "Left"})).toBe(false);
    });

    test("a pressed pad button or a pushed stick becomes a pad binding; unnamed buttons and small pushes do not", () => {
        expect(bindingOfPadButton(0)).toEqual({kind: "gamepadButton", button: "South"});
        expect(bindingOfPadButton(16)).toEqual({kind: "gamepadButton", button: "Home"});
        expect(bindingOfPadButton(17)).toBeUndefined();
        expect(bindingOfPadAxis(1, -0.9)).toEqual({kind: "gamepadAxis", axis: "LeftY", direction: "Negative", threshold: DEFAULT_GAMEPAD_AXIS_THRESHOLD});
        expect(bindingOfPadAxis(2, CAPTURE_AXIS_DEFLECTION)).toEqual({kind: "gamepadAxis", axis: "RightX", direction: "Positive", threshold: DEFAULT_GAMEPAD_AXIS_THRESHOLD});
        expect(bindingOfPadAxis(0, 0.2)).toBeUndefined();
        expect(bindingOfPadAxis(4, 1)).toBeUndefined();
    });

    test("adding, renaming, moving and removing actions writes the asset the engine loads", () => {
        let draft = withNewAction(opened());
        expect(draft.actions[2].name).toBe(NEW_ACTION_NAME);
        expect(uniqueActionName(draft)).toBe(`${NEW_ACTION_NAME}2`);
        draft = withActionRenamed(draft, 2, "fire");
        draft = withBinding(draft, 2, {kind: "key", key: "Space"});
        draft = withBinding(draft, 2, {kind: "button", button: "Left"});
        draft = withActionMoved(draft, 2, -1);
        expect(draft.actions.map(action => action.name)).toEqual(["moveUp", "fire", "quit"]);
        expect(actionsOf(draft)).toEqual([
            {name: "moveUp", keys: ["W", "Up"], chords: [], buttons: [], ...NO_PAD_BINDINGS},
            {name: "fire", keys: ["Space"], chords: [], buttons: ["Left"], ...NO_PAD_BINDINGS},
            {name: "quit", keys: ["Escape"], chords: [{key: "C", ctrl: true, alt: false, shift: false, meta: false}], buttons: ["Right"], ...QUIT_PAD_BINDINGS, deadZone: 0.25},
        ]);
        draft = withoutAction(draft, 0);
        expect(draft.actions.map(action => action.name)).toEqual(["fire", "quit"]);
        expect(isInputMapDirty(opened(), draft)).toBe(true);
    });

    test("removing a binding keeps the others in order, and a binding the action already has is not added twice", () => {
        let draft = withoutBinding(opened(), 1, 1);
        expect(draft.actions[1].bindings.map(bindingText)).toEqual(["Escape", "Mouse Right", "Pad Start", "Pad LeftY- ≥ 0.75"]);
        draft = withBinding(draft, 1, {kind: "key", key: "Escape"});
        expect(draft.actions[1].bindings.length).toBe(4);
        draft = withBinding(draft, 1, {kind: "chord", key: "Q", ...NO_MODIFIERS, ctrl: true});
        expect(actionsOf(draft)).toEqual([
            {name: "moveUp", keys: ["W", "Up"], chords: [], buttons: [], ...NO_PAD_BINDINGS},
            {name: "quit", keys: ["Escape"], chords: [{key: "Q", ctrl: true, alt: false, shift: false, meta: false}], buttons: ["Right"], ...QUIT_PAD_BINDINGS, deadZone: 0.25},
        ]);
    });

    test("moves and edits past either end leave the draft alone", () => {
        const draft = opened();
        expect(withActionMoved(draft, 0, -1)).toBe(draft);
        expect(withActionMoved(draft, 1, 1)).toBe(draft);
        expect(withoutAction(draft, 5)).toBe(draft);
        expect(withBinding(draft, 5, {kind: "key", key: "A"})).toBe(draft);
    });

    test("a captured key becomes a key binding, with modifiers a chord, and a modifier key alone a key", () => {
        expect(bindingOfCapturedKey({key: Key.W, ...NO_MODIFIERS})).toEqual({kind: "key", key: "W"});
        expect(bindingOfCapturedKey({key: Key.Enter, ...NO_MODIFIERS})).toEqual({kind: "key", key: "Enter"});
        expect(bindingOfCapturedKey({key: Key.S, ...NO_MODIFIERS, ctrl: true, shift: true})).toEqual({kind: "chord", key: "S", ctrl: true, alt: false, shift: true, meta: false});
        expect(bindingOfCapturedKey({key: Key.Shift, ...NO_MODIFIERS, shift: true})).toEqual({kind: "key", key: "Shift"});
        expect([Key.Shift, Key.Ctrl, Key.Alt, Key.Meta, Key.W].map(isModifierKey)).toEqual([true, true, true, true, false]);
    });

    test("empty, padded and repeated action names and unknown keys or buttons are problems of their action", () => {
        let draft = withNewAction(withNewAction(EMPTY_INPUT_MAP, ""), " jump ");
        draft = withNewAction(draft, "fire");
        draft = withNewAction(draft, "fire");
        draft = withBinding(draft, 2, {kind: "key", key: "Hyper"});
        draft = withBinding(draft, 2, {kind: "button", button: "Back"});
        draft = withBinding(draft, 2, {kind: "gamepadButton", button: "Turbo"});
        const problems = inputMapProblems(draft);
        expect([...problems.keys()]).toEqual([0, 1, 2, 3]);
        expect(problems.get(0)?.[0]).toBe("The action needs a name; code looks actions up by it");
        expect(problems.get(1)?.[0].startsWith(`" jump " has spaces around it`)).toBe(true);
        expect(problems.get(2)?.length).toBe(3);
        expect(problems.get(3)?.[0]).toBe(`"fire" is already the name of action 3; action names must be unique`);
        expect(inputMapProblems(opened()).size).toBe(0);
    });

    test("the key and button names are the engine's enum member names", () => {
        expect(INPUT_KEY_NAMES.includes("Escape") && INPUT_KEY_NAMES.includes("Num1") && INPUT_KEY_NAMES.includes("F12")).toBe(true);
        expect(INPUT_KEY_NAMES.includes("escape")).toBe(false);
        expect(INPUT_BUTTON_NAMES).toEqual(["Left", "Middle", "Right"]);
        expect(INPUT_PAD_BUTTON_NAMES[0]).toBe("South");
        expect(INPUT_PAD_BUTTON_NAMES[INPUT_PAD_BUTTON_NAMES.length - 1]).toBe("Home");
        expect(INPUT_PAD_STICK_CHOICES.length).toBe(8);
    });

    test("unknown pad buttons, axes and directions and thresholds outside 0 to 1 keep the file from opening", () => {
        const problemsOf = (text: string): readonly string[] => {
            const opening = openInputMapDraft(text);
            return opening.ok ? [] : opening.problems;
        };
        expect(problemsOf(INPUT_ASSET.replace("\"Start\"", "\"Turbo\""))).toEqual([`actions[1].gamepadButtons has "Turbo", which is not a pad button (${INPUT_PAD_BUTTON_NAMES.join(", ")})`]);
        expect(problemsOf(INPUT_ASSET.replace("\"Start\"", "7"))).toEqual(["actions[1].gamepadButtons must be a list of pad button names"]);
        expect(problemsOf(INPUT_ASSET.replace("\"LeftY\"", "\"LeftZ\""))).toEqual(["actions[1].gamepadAxes[0].axis must be a pad axis (LeftX, LeftY, RightX, RightY)"]);
        expect(problemsOf(INPUT_ASSET.replace("\"Negative\"", "\"Down\""))).toEqual(["actions[1].gamepadAxes[0].direction must be Positive or Negative"]);
        expect(problemsOf(INPUT_ASSET.replace("0.75", "1.5"))).toEqual(["actions[1].gamepadAxes[0].threshold must be a number from 0 to 1"]);
        expect(problemsOf(INPUT_ASSET.replace("0.75", "-0.1"))).toEqual(["actions[1].gamepadAxes[0].threshold must be a number from 0 to 1"]);
        expect(problemsOf(INPUT_ASSET.replace("0.75", "\"high\""))).toEqual(["actions[1].gamepadAxes[0].threshold must be a number from 0 to 1"]);
        expect(problemsOf(INPUT_ASSET.replace("\"gamepadAxes\": []", "\"gamepadAxes\": [3]"))).toEqual(["actions[0].gamepadAxes[0] must be an object {\"axis\", \"direction\", \"threshold\"}"]);
    });

    test("files that are not an input map, or hold malformed actions, do not open", () => {
        const tuning = INPUT_ASSET.replace("\"InputMap\"", "\"SwarmTuning\"");
        expect(openInputMapDraft(tuning, "assets/tuning.asset.json")).toEqual({ok: false, problems: ["assets/tuning.asset.json holds a SwarmTuning, not an InputMap"]});
        expect(openInputMapDraft("nope").ok).toBe(false);
        const badKeys = INPUT_ASSET.replace("\"W\",", "3,");
        expect(openInputMapDraft(badKeys)).toEqual({ok: false, problems: ["actions[0].keys must be a list of key names"]});
        const empty = openInputMapDraft("{\"format\": \"jsengine-asset\", \"version\": 1, \"type\": \"InputMap\", \"fields\": {}}");
        expect(empty.ok && empty.draft.actions.length === 0).toBe(true);
    });
});
