import { i18n } from "../../../i18n";
import { t } from "../../../i18n-helpers";

/**
 * The core engine reports runtime faults as plain English strings (e.g. `Stack "B" is empty.`).
 * This maps the ones a student can trigger to localized, explanatory messages so the
 * feedback says what happened and how to try again. Unknown messages pass through unchanged.
 */
const operationName = (operation: string): string => {
  const key = `operations.${operation}`;
  return i18n.exists(key) ? t(key) : operation;
};

type Rule = { pattern: RegExp; render: (match: RegExpMatchArray) => string };

const RULES: Rule[] = [
  {
    pattern: /^Stack "(.+)" is empty\.$/,
    render: ([, id]) => t("playSession.runtimeErrors.emptyStack", { id })
  },
  {
    pattern: /^Queue "(.+)" is empty\.$/,
    render: ([, id]) => t("playSession.runtimeErrors.emptyQueue", { id })
  },
  {
    pattern: /^(?:List|DoublyLinkedList|CircularList) "(.+)" is empty\.$/,
    render: ([, id]) => t("playSession.runtimeErrors.emptyList", { id })
  },
  {
    pattern: /^Index (-?\d+) out of bounds(?: for \w+)? in (?:list|doubly-linked-list) "(.+)"\.$/,
    render: ([, index, id]) => t("playSession.runtimeErrors.outOfBounds", { index, id })
  },
  {
    pattern: /^No value available to insert into "(.+)"\.$/,
    render: ([, id]) => t("playSession.runtimeErrors.noValueToInsert", { id })
  },
  {
    pattern: /^Structure "(.+)" does not exist\.$/,
    render: ([, id]) => t("playSession.runtimeErrors.structureMissing", { id })
  },
  {
    pattern: /^\w+ "(.+)" only supports (\w+) for (?:insertion|extraction)\.$/,
    render: ([, id, operation]) => t("playSession.runtimeErrors.onlyOperation", { id, operation: operationName(operation) })
  },
  {
    pattern: /^\w+ "(.+)"(?: \([\w-]+\))? does not support (?:query|mutate) "(\w+)"\.$/,
    render: ([, id, operation]) => t("playSession.runtimeErrors.unsupportedOperation", { id, operation: operationName(operation) })
  }
];

export const localizeEngineError = (message: string): string => {
  for (const rule of RULES) {
    const match = message.match(rule.pattern);
    if (match) return rule.render(match);
  }
  return message;
};
