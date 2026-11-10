import {
  LevelScriptSyntaxError,
  type SourceLocation,
  type ValidatorExpression,
  type ValidatorHook,
  type ValidatorProgramAst,
  type ValidatorStatement,
  type ValidatorRule
} from "./types";

type TokenKind = "identifier" | "number" | "string" | "symbol" | "eof";

interface Token {
  kind: TokenKind;
  value: string;
  location: SourceLocation;
}

const TWO_CHARACTER_SYMBOLS = new Set(["==", "!=", ">=", "<=", "&&", "||"]);
const ONE_CHARACTER_SYMBOLS = new Set(["{", "}", "(", ")", "[", "]", ".", ",", ";", ":", "!", ">", "<"]);

const tokenize = (source: string): Token[] => {
  const tokens: Token[] = [];
  let index = 0;
  let line = 1;
  let column = 1;

  const location = (): SourceLocation => ({ line, column });
  const advance = (): string => {
    const value = source[index++] ?? "";
    if (value === "\n") {
      line += 1;
      column = 1;
    } else {
      column += 1;
    }
    return value;
  };

  while (index < source.length) {
    const current = source[index]!;
    if (/\s/.test(current)) {
      advance();
      continue;
    }
    if (current === "/" && source[index + 1] === "/") {
      while (index < source.length && source[index] !== "\n") advance();
      continue;
    }

    const start = location();
    if (/[A-Za-z_]/.test(current)) {
      let value = "";
      while (index < source.length && /[A-Za-z0-9_]/.test(source[index]!)) value += advance();
      tokens.push({ kind: "identifier", value, location: start });
      continue;
    }
    if (/\d/.test(current) || (current === "-" && /\d/.test(source[index + 1] ?? ""))) {
      let value = "";
      if (current === "-") value += advance();
      while (index < source.length && /[\d.]/.test(source[index]!)) value += advance();
      if (!Number.isFinite(Number(value))) throw new LevelScriptSyntaxError("Invalid number", start);
      tokens.push({ kind: "number", value, location: start });
      continue;
    }
    if (current === '"' || current === "'") {
      const quote = advance();
      let value = "";
      while (index < source.length && source[index] !== quote) {
        const part = advance();
        if (part === "\\") {
          const escaped = advance();
          if (!escaped) throw new LevelScriptSyntaxError("Unterminated string", start);
          if (escaped === "u") {
            const hex = source.slice(index, index + 4);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new LevelScriptSyntaxError("Invalid Unicode escape", start);
            for (let digit = 0; digit < 4; digit += 1) advance();
            value += String.fromCharCode(parseInt(hex, 16));
          } else {
            const escapes: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "\\": "\\", '"': '"', "'": "'", "/": "/" };
            if (!(escaped in escapes)) throw new LevelScriptSyntaxError("Invalid string escape", start);
            value += escapes[escaped];
          }
        } else {
          value += part;
        }
      }
      if (source[index] !== quote) throw new LevelScriptSyntaxError("Unterminated string", start);
      advance();
      tokens.push({ kind: "string", value, location: start });
      continue;
    }

    const pair = source.slice(index, index + 2);
    if (TWO_CHARACTER_SYMBOLS.has(pair)) {
      advance();
      advance();
      tokens.push({ kind: "symbol", value: pair, location: start });
      continue;
    }
    if (ONE_CHARACTER_SYMBOLS.has(current)) {
      tokens.push({ kind: "symbol", value: advance(), location: start });
      continue;
    }
    throw new LevelScriptSyntaxError(`Unexpected character "${current}"`, start);
  }
  tokens.push({ kind: "eof", value: "", location: location() });
  return tokens;
};

class Parser {
  private index = 0;

  public constructor(private readonly tokens: Token[]) {}

  public parseProgram(): ValidatorProgramAst {
    this.expectWord("validator");
    const name = this.expect("identifier");
    this.expectSymbol("{");
    const rules: ValidatorRule[] = [];
    let hasRulesBlock = false;
    const hooks: ValidatorHook[] = [];
    while (!this.matchesSymbol("}")) {
      if (this.current().kind === "eof") this.fail("Expected validator hook");
      if (this.matchesWord("rules")) {
        if (hasRulesBlock) this.fail("Only one rules block is allowed");
        hasRulesBlock = true;
        rules.push(...this.parseRules());
      } else {
        const hook = this.parseHook();
        if (hooks.some((existing) => existing.phase === hook.phase)) this.fail(`Duplicate ${hook.phase} hook`, hook.location);
        hooks.push(hook);
      }
    }
    this.expectSymbol("}");
    this.expect("eof");
    if (hooks.length === 0 && !hasRulesBlock) this.fail("Validator needs a rules block or hook", name.location);
    return { kind: "validator-program", name: name.value, hasRulesBlock, rules, hooks };
  }

  private parseRules(): ValidatorRule[] {
    this.expectWord("rules"); this.expectSymbol("{");
    const rules: ValidatorRule[] = [];
    while (!this.matchesSymbol("}")) {
      const token = this.expect("identifier"); this.expectSymbol("(");
      const structureId = this.current();
      if (structureId.kind !== "identifier" && structureId.kind !== "string") this.fail("Expected structure identifier or string", structureId.location);
      this.advance();
      if (!structureId.value) this.fail("Structure ID cannot be empty", structureId.location);
      const options = new Map<string, number | boolean>();
      const allowed = token.value === "sizeBound" ? ["min", "max"] : token.value === "valueRange" ? ["min", "max", "numericOnly"] : [];
      while (this.matchesSymbol(",")) {
        this.expectSymbol(",");
        const key = this.expect("identifier");
        if (!allowed.includes(key.value)) this.fail(`Unknown option "${key.value}" for ${token.value}`, key.location);
        if (options.has(key.value)) this.fail(`Duplicate option "${key.value}"`, key.location);
        this.expectSymbol(":");
        const value = this.current();
        if (key.value === "numericOnly" && value.kind === "identifier" && (value.value === "true" || value.value === "false")) options.set(key.value, value.value === "true");
        else if (key.value !== "numericOnly" && value.kind === "number") options.set(key.value, Number(value.value));
        else this.fail(`Invalid value for "${key.value}"`, value.location);
        this.advance();
      }
      this.expectSymbol(")"); this.expectSymbol(";");
      const min = typeof options.get("min") === "number" ? options.get("min") as number : null; const max = typeof options.get("max") === "number" ? options.get("max") as number : null;
      if (token.value === "sizeBound") rules.push({ kind: "size-bound", structureId: structureId.value, min, max, location: token.location });
      else if (token.value === "valueRange") rules.push({ kind: "value-range", structureId: structureId.value, numericOnly: options.get("numericOnly") === true, min, max, location: token.location });
      else if (token.value === "descendingStack") rules.push({ kind: "descending-stack", structureId: structureId.value, location: token.location });
      else this.fail(`Unsupported rule "${token.value}"`, token.location);
    }
    this.expectSymbol("}"); return rules;
  }

  private parseHook(): ValidatorHook {
    const token = this.expect("identifier");
    if (token.value !== "afterStep" && token.value !== "onComplete") {
      this.fail('Expected "afterStep" or "onComplete"', token.location);
    }
    return {
      kind: "hook",
      phase: token.value,
      statements: this.parseBlock(),
      location: token.location
    };
  }

  private parseBlock(): ValidatorStatement[] {
    this.expectSymbol("{");
    const statements: ValidatorStatement[] = [];
    while (!this.matchesSymbol("}")) {
      if (this.current().kind === "eof") this.fail("Unterminated block");
      statements.push(this.parseStatement());
    }
    this.expectSymbol("}");
    return statements;
  }

  private parseStatement(): ValidatorStatement {
    const token = this.expect("identifier");
    switch (token.value) {
      case "assert": {
        this.expectSymbol("(");
        const condition = this.parseExpression();
        const message = this.matchesSymbol(",") ? (this.expectSymbol(","), this.parseExpression()) : null;
        this.expectSymbol(")");
        this.expectSymbol(";");
        return { kind: "assert", condition, message, location: token.location };
      }
      case "fail": {
        let message: ValidatorExpression | null = null;
        if (!this.matchesSymbol(";")) {
          this.expectSymbol("(");
          message = this.parseExpression();
          this.expectSymbol(")");
        }
        this.expectSymbol(";");
        return { kind: "fail", message, location: token.location };
      }
      case "pass":
        this.expectSymbol(";");
        return { kind: "pass", location: token.location };
      case "if": {
        this.expectSymbol("(");
        const condition = this.parseExpression();
        this.expectSymbol(")");
        const thenBody = this.parseBlock();
        const elseBody = this.matchesWord("else") ? (this.expectWord("else"), this.parseBlock()) : null;
        return { kind: "if", condition, thenBody, elseBody, location: token.location };
      }
      case "for": {
        this.expectSymbol("(");
        const itemName = this.expect("identifier");
        this.expectWord("of");
        const source = this.parseExpression();
        this.expectSymbol(")");
        return { kind: "for-of", itemName: itemName.value, source, body: this.parseBlock(), location: token.location };
      }
      default:
        this.fail(`Unsupported statement "${token.value}"`, token.location);
    }
  }

  private parseExpression(minPrecedence = 0): ValidatorExpression {
    let left = this.parseUnary();
    const precedence: Record<string, number> = { "||": 1, "&&": 2, "==": 3, "!=": 3, ">": 4, ">=": 4, "<": 4, "<=": 4 };
    while (true) {
      const operator = this.current();
      const currentPrecedence = precedence[operator.value] ?? -1;
      if (currentPrecedence < minPrecedence) break;
      this.advance();
      const right = this.parseExpression(currentPrecedence + 1);
      left = { kind: "binary", operator: operator.value as never, left, right, location: operator.location };
    }
    return left;
  }

  private parseUnary(): ValidatorExpression {
    if (this.matchesSymbol("!")) {
      const token = this.expectSymbol("!");
      return { kind: "unary", operator: "!", operand: this.parseUnary(), location: token.location };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): ValidatorExpression {
    let expression = this.parsePrimary();
    while (true) {
      if (this.matchesSymbol(".")) {
        this.advance();
        const property = this.expect("identifier");
        expression = { kind: "member", object: expression, property: property.value, location: property.location };
      } else if (this.matchesSymbol("(")) {
        const location = this.expectSymbol("(").location;
        const args: ValidatorExpression[] = [];
        if (!this.matchesSymbol(")")) {
          do {
            args.push(this.parseExpression());
            if (!this.matchesSymbol(",")) break;
            this.advance();
          } while (!this.matchesSymbol(")"));
        }
        this.expectSymbol(")");
        expression = { kind: "call", callee: expression, args, location };
      } else {
        return expression;
      }
    }
  }

  private parsePrimary(): ValidatorExpression {
    const token = this.current();
    if (token.kind === "string") {
      this.advance();
      return { kind: "literal", value: token.value, location: token.location };
    }
    if (token.kind === "number") {
      this.advance();
      return { kind: "literal", value: Number(token.value), location: token.location };
    }
    if (token.kind === "identifier") {
      this.advance();
      if (token.value === "true" || token.value === "false" || token.value === "null") {
        return { kind: "literal", value: token.value === "null" ? null : token.value === "true", location: token.location };
      }
      return { kind: "identifier", name: token.value, location: token.location };
    }
    if (this.matchesSymbol("[")) {
      const location = this.expectSymbol("[").location;
      const elements: ValidatorExpression[] = [];
      if (!this.matchesSymbol("]")) {
        do {
          elements.push(this.parseExpression());
          if (!this.matchesSymbol(",")) break;
          this.advance();
        } while (!this.matchesSymbol("]"));
      }
      this.expectSymbol("]");
      return { kind: "array", elements, location };
    }
    if (this.matchesSymbol("(")) {
      this.advance();
      const expression = this.parseExpression();
      this.expectSymbol(")");
      return expression;
    }
    this.fail("Expected expression", token.location);
  }

  private current(): Token { return this.tokens[this.index]!; }
  private advance(): Token { return this.tokens[this.index++]!; }
  private matchesSymbol(value: string): boolean { const token = this.current(); return token.kind === "symbol" && token.value === value; }
  private matchesWord(value: string): boolean { const token = this.current(); return token.kind === "identifier" && token.value === value; }
  private expect(kind: TokenKind): Token { const token = this.current(); if (token.kind !== kind) this.fail(`Expected ${kind}`, token.location); return this.advance(); }
  private expectSymbol(value: string): Token { const token = this.current(); if (!this.matchesSymbol(value)) this.fail(`Expected "${value}"`, token.location); return this.advance(); }
  private expectWord(value: string): Token { const token = this.current(); if (!this.matchesWord(value)) this.fail(`Expected "${value}"`, token.location); return this.advance(); }
  private fail(message: string, location = this.current().location): never { throw new LevelScriptSyntaxError(message, location); }
}

export const parseLevelScript = (source: string): ValidatorProgramAst =>
  new Parser(tokenize(source)).parseProgram();

/** Source offsets for the top-level rules block, excluding surrounding whitespace. */
export const findRulesBlockRange = (source: string): { start: number; end: number } | null => {
  parseLevelScript(source);
  const tokens = tokenize(source);
  const lines = source.split("\n");
  const offset = (location: SourceLocation) =>
    lines.slice(0, location.line - 1).reduce((total, line) => total + line.length + 1, 0) + location.column - 1;
  let depth = 0;
  let start: number | null = null;
  for (const token of tokens) {
    if (token.kind === "identifier" && token.value === "rules" && depth === 1) start = offset(token.location);
    if (token.kind !== "symbol") continue;
    if (token.value === "{") depth += 1;
    if (token.value === "}") {
      depth -= 1;
      if (start !== null && depth === 1) return { start, end: offset(token.location) + 1 };
    }
  }
  return null;
};

/** The final validator brace, ignoring braces inside strings and comments. */
export const findValidatorClosingBrace = (source: string): number => {
  parseLevelScript(source);
  const token = tokenize(source).filter((item) => item.kind === "symbol" && item.value === "}").at(-1)!;
  const lines = source.split("\n");
  return lines.slice(0, token.location.line - 1).reduce((total, line) => total + line.length + 1, 0) + token.location.column - 1;
};
