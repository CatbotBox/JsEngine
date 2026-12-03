import {NETWORK_PLAY_FIELDS, withNetworkPlayField} from "../../model/networkPlayDraft";
import type {NetworkPlayDraft, NetworkPlayField} from "../../model/networkPlayDraft";
import {
    CLIENT_COUNT_FIELD, CLIENT_COUNT_HINT, CONDITIONS_NOTE, MULTIPLAYER_PLAY_SECTION_TITLE, NETWORK_FIELD_LABELS, NETWORK_UNAVAILABLE_TEXT, SETTINGS_LOADING_TEXT, SIMULATED_NETWORK_SECTION_TITLE,
} from "../../model/projectSettingsTexts";
import {SettingsPage} from "./settingsPage";
import type {SettingsPageContext} from "./settingsPageContext";

export const SINGLE_PLAYER_APP_NOTE = "The editor app plays single-player for now: these settings drive multiplayer Play in the editor page (jsengine edit), which keeps them in .jsengine/editor.json.";

const NO_PLACEHOLDER = "";

function addField(page: SettingsPage, field: NetworkPlayField, draft: () => NetworkPlayDraft): void {
    const {model, page: root} = page.context;
    page.textField(root, field, NETWORK_FIELD_LABELS[field], draft()[field], NO_PLACEHOLDER, text => model.setNetworkDraft(withNetworkPlayField(draft(), field, text)));
    page.fieldProblemSlot(root, `${field}Problems`, () => {
        const problem = model.networkProblems().get(field);
        return problem === undefined ? undefined : [problem];
    });
}

export function buildNetworkPage(context: SettingsPageContext): SettingsPage {
    const page = new SettingsPage(context);
    const {model, page: root} = context;
    if (model.manifest === undefined) {
        page.note(root, "loading", SETTINGS_LOADING_TEXT);
        return page;
    }
    const network = model.network;
    if (network.kind === "unavailable") {
        page.note(root, "unavailable", NETWORK_UNAVAILABLE_TEXT);
        return page;
    }
    const draft = (): NetworkPlayDraft => model.network.kind === "loaded" ? model.network.draft : network.draft;
    page.note(root, "singlePlayer", SINGLE_PLAYER_APP_NOTE);
    page.heading(root, "playHeading", MULTIPLAYER_PLAY_SECTION_TITLE);
    addField(page, CLIENT_COUNT_FIELD, draft);
    page.hint(root, "clientCountNote", CLIENT_COUNT_HINT);
    page.heading(root, "conditionsHeading", SIMULATED_NETWORK_SECTION_TITLE);
    for (const field of NETWORK_PLAY_FIELDS) if (field !== CLIENT_COUNT_FIELD) addField(page, field, draft);
    page.hint(root, "conditionsNote", CONDITIONS_NOTE);
    return page;
}
