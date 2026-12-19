import {severityOfReportProblem} from "../../project/blueprintReportApi";
import type {BlueprintReportProblem} from "../../project/blueprintReportApi";
import {NAME_LIST_LABELS} from "./blueprintGraphSettingActions";
import {BLUEPRINT_NAME_LISTS} from "./blueprintGraphSettingEdits";
import type {BlueprintNameList} from "./blueprintGraphSettingEdits";

export type BlueprintProblemPlace = "onItsNode" | "inTheGraph";

interface SubjectLabel {
    readonly path: RegExp;
    readonly label: string;
}

const BLUEPRINT_WARNING_PREFIX = "warning: ";

const SUBJECT_SEPARATOR = ": ";
const NO_PREFIX = "";
const WORD_SEPARATOR = " ";
const MEMBER_SEPARATOR = ".";
const SETTING_PATH = /^values\.(\w+)/;
const NAME_LIST_ITEM_PATH = /^(?:component|settings)\.(\w+)\[\d+\]$/;
const GRAPH_SUBJECT_LABELS: readonly SubjectLabel[] = [
    {path: /^(?:component|settings)\.(\w+)$/, label: "$1"},
    {path: /^variables\[\d+\]\.(\w+)$/, label: "variable $1"},
    {path: /^functions\[\d+\]\.(input|output)s\[\d+\]\.name$/, label: "function $1 name"},
    {path: /^functions\[\d+\]\.name$/, label: "function name"},
    {path: /^functions\[\d+\](?:\.nodes)?$/, label: "function"},
];

function isNameList(name: string): name is BlueprintNameList {
    return (BLUEPRINT_NAME_LISTS as readonly string[]).includes(name);
}

function graphSubjectLabel(subject: string): string {
    const listed = NAME_LIST_ITEM_PATH.exec(subject)?.[1];
    if (listed !== undefined && isNameList(listed)) return NAME_LIST_LABELS[listed].heading;
    const known = GRAPH_SUBJECT_LABELS.find(({path}) => path.test(subject));
    return known === undefined ? subject : subject.replace(known.path, known.label);
}

function nodeSubjectLabel(subject: string, nodeId: string): string {
    const ownPinPrefix = nodeId + MEMBER_SEPARATOR;
    if (subject.startsWith(ownPinPrefix)) return subject.slice(ownPinPrefix.length);
    return SETTING_PATH.exec(subject)?.[1] ?? graphSubjectLabel(subject);
}

function placedProblemText(problem: BlueprintReportProblem, place: BlueprintProblemPlace): string {
    const nodeId = problem.nodeId;
    if (nodeId === undefined) return graphSubjectLabel(problem.subject) + SUBJECT_SEPARATOR + problem.message;
    const label = nodeSubjectLabel(problem.subject, nodeId);
    const shown = place === "inTheGraph" && label !== nodeId ? nodeId + WORD_SEPARATOR + label : label;
    return shown + SUBJECT_SEPARATOR + problem.message;
}

export function blueprintProblemText(problem: BlueprintReportProblem, place: BlueprintProblemPlace): string {
    const prefix = severityOfReportProblem(problem) === "warning" ? BLUEPRINT_WARNING_PREFIX : NO_PREFIX;
    return prefix + placedProblemText(problem, place);
}
