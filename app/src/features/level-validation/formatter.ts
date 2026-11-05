import type { ValidatorExpression, ValidatorProgramAst, ValidatorStatement } from "./types";

const formatExpression = (expression: ValidatorExpression): string => {
  switch (expression.kind) {
    case "literal": return typeof expression.value === "string" ? JSON.stringify(expression.value) : String(expression.value);
    case "array": return `[${expression.elements.map(formatExpression).join(", ")}]`;
    case "identifier": return expression.name;
    case "member": return `${formatExpression(expression.object)}.${expression.property}`;
    case "call": return `${formatExpression(expression.callee)}(${expression.args.map(formatExpression).join(", ")})`;
    case "unary": return `!${formatExpression(expression.operand)}`;
    case "binary": return `${formatExpression(expression.left)} ${expression.operator} ${formatExpression(expression.right)}`;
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
  ...program.hooks.flatMap((hook) => [
    `  ${hook.phase} {`,
    ...formatStatements(hook.statements, "    "),
    "  }"
  ]),
  "}"
].join("\n");
