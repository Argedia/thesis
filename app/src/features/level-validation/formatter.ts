import type { ValidatorExpression, ValidatorProgramAst, ValidatorRule, ValidatorStatement } from "./types";

const formatRule = (rule: ValidatorRule): string => {
  const structureId = /^[A-Za-z_][A-Za-z0-9_]*$/.test(rule.structureId) ? rule.structureId : JSON.stringify(rule.structureId);
  switch (rule.kind) {
    case "size-bound": return `sizeBound(${structureId}${rule.min !== null ? `, min: ${rule.min}` : ""}${rule.max !== null ? `, max: ${rule.max}` : ""});`;
    case "value-range": return `valueRange(${structureId}${rule.numericOnly ? ", numericOnly: true" : ""}${rule.min !== null ? `, min: ${rule.min}` : ""}${rule.max !== null ? `, max: ${rule.max}` : ""});`;
    case "descending-stack": return `descendingStack(${structureId});`;
  }
};

const formatExpression = (expression: ValidatorExpression): string => {
  switch (expression.kind) {
    case "literal": return typeof expression.value === "string" ? JSON.stringify(expression.value) : String(expression.value);
    case "array": return `[${expression.elements.map(formatExpression).join(", ")}]`;
    case "identifier": return expression.name;
    case "member": return `${expression.object.kind === "binary" || expression.object.kind === "unary" ? `(${formatExpression(expression.object)})` : formatExpression(expression.object)}.${expression.property}`;
    case "call": return `${expression.callee.kind === "binary" || expression.callee.kind === "unary" ? `(${formatExpression(expression.callee)})` : formatExpression(expression.callee)}(${expression.args.map(formatExpression).join(", ")})`;
    case "unary": return `!${expression.operand.kind === "binary" ? `(${formatExpression(expression.operand)})` : formatExpression(expression.operand)}`;
    case "binary": {
      const precedence: Record<string, number> = { "||": 1, "&&": 2, "==": 3, "!=": 3, ">": 4, ">=": 4, "<": 4, "<=": 4 };
      const child = (value: ValidatorExpression, right: boolean) => {
        const formatted = formatExpression(value);
        return value.kind === "binary" && (precedence[value.operator]! < precedence[expression.operator]! || (right && precedence[value.operator] === precedence[expression.operator])) ? `(${formatted})` : formatted;
      };
      return `${child(expression.left, false)} ${expression.operator} ${child(expression.right, true)}`;
    }
  }
};

const formatStatements = (statements: ValidatorStatement[], indent: string): string[] =>
  statements.flatMap((statement) => {
    switch (statement.kind) {
      case "assert": return [`${indent}assert(${formatExpression(statement.condition)}${statement.message ? `, ${formatExpression(statement.message)}` : ""});`];
      case "fail": return [`${indent}fail${statement.message ? `(${formatExpression(statement.message)})` : ""};`];
      case "pass": return [`${indent}pass;`];
      case "if": return [
        `${indent}if (${formatExpression(statement.condition)}) {`,
        ...formatStatements(statement.thenBody, `${indent}  `),
        `${indent}}`,
        ...(statement.elseBody ? [`${indent}else {`, ...formatStatements(statement.elseBody, `${indent}  `), `${indent}}`] : [])
      ];
      case "for-of": return [
        `${indent}for (${statement.itemName} of ${formatExpression(statement.source)}) {`,
        ...formatStatements(statement.body, `${indent}  `),
        `${indent}}`
      ];
    }
  });

export const formatLevelScript = (program: ValidatorProgramAst): string => [
  `validator ${program.name} {`,
  ...(program.hasRulesBlock ? ["  rules {", ...program.rules.map((rule) => `    ${formatRule(rule)}`), "  }"] : []),
  ...program.hooks.flatMap((hook) => [
    `  ${hook.phase} {`,
    ...formatStatements(hook.statements, "    "),
    "  }"
  ]),
  "}"
].join("\n");
