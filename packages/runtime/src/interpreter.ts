import type {
  Expression,
  Statement,
  FunctionDeclaration,
  BlockStatement,
  VariableDeclaration
} from "@su-lang/ast";
import type { Token } from "@su-lang/lexer";
import type {
  SValue,
  SNull,
  SNumber,
  SString,
  SBoolean,
  SArray,
  SObject,
  SFunction,
  SNativeFunction,
  SClass,
  SInstance
} from "./values.ts";
import {
  isNull,
  isNumber,
  isString,
  isBoolean,
  isArray,
  isObject,
  isFunction,
  isClass,
  isInstance,
  makeNull,
  makeNumber,
  makeString,
  makeBoolean,
  makeArray,
  makeObject,
  makeNativeFunction
} from "./values.ts";
import { Environment } from "./environment.ts";
import { RuntimeError, ReturnError, BreakError, ContinueError } from "./runtime-error.ts";

/**
 * Options for constructing the SuLang interpreter.
 */
export interface InterpreterOptions {
  /** Provides input for the `input()` native. Receives the prompt string. */
  input?: (prompt: string) => string;
  /** Optional output sink. Receives printed strings. Defaults to process.stdout. */
  output?: (text: string) => void;
  /** Resolves module identifiers to a map of exported values. */
  resolveModule?: (moduleName: string, importerDir: string | null) => Record<string, SValue> | null;
}

/**
 * SuLang tree-walking interpreter.
 *
 * Evaluates a SuLang AST against a chain of lexical environments. Never uses
 * eval() or Function(); every construct is implemented directly.
 */
export class Interpreter {
  private globals = new Environment();
  private env: Environment;
  private locals = new Map<Expression, number>();

  private readonly inputProvider: ((prompt: string) => string) | undefined;
  private readonly outputSink: (text: string) => void;
  private readonly resolveModule: InterpreterOptions["resolveModule"];

  constructor(options: InterpreterOptions = {}) {
    this.inputProvider = options.input;
    this.outputSink = options.output ?? ((text: string) => {
      process.stdout.write(text);
    });
    this.resolveModule = options.resolveModule;
    this.env = this.globals;
    this.defineGlobals();
  }

  /* ------------------------------------------------------------------ */
  // Public API
  /* ------------------------------------------------------------------ */

  /** Execute a list of statements in the global environment. */
  interpret(statements: Statement[]): { ok: true; value: SValue } | { ok: false; error: RuntimeError } {
    try {
      let value: SValue = makeNull();
      for (const statement of statements) {
        value = this.execute(statement);
      }
      return { ok: true, value };
    } catch (error) {
      if (error instanceof RuntimeError) {
        return { ok: false, error };
      }
      if (error instanceof ReturnError) {
        return {
          ok: false,
          error: new RuntimeError("Return statement outside of function.", 0, 0)
        };
      }
      if (error instanceof BreakError) {
        return {
          ok: false,
          error: new RuntimeError("Break statement outside of loop.", 0, 0)
        };
      }
      if (error instanceof ContinueError) {
        return {
          ok: false,
          error: new RuntimeError("Continue statement outside of loop.", 0, 0)
        };
      }
      throw error;
    }
  }

  /** Resolve a variable expression's scope distance (set by the resolver). */
  resolve(expression: Expression, distance: number): void {
    this.locals.set(expression, distance);
  }

  /** Define a global value (used to register built-ins and stdlib). */
  defineGlobal(name: string, value: SValue): void {
    this.globals.define(name, value);
  }

  /* ------------------------------------------------------------------ */
  // Statement execution
  /* ------------------------------------------------------------------ */

  private execute(statement: Statement): SValue {
    switch (statement.kind) {
      case "VarDecl":
        return this.executeVarDecl(statement);
      case "Block":
        return this.executeBlock(statement);
      case "Expression":
        return this.evaluate(statement.expression);
      case "If":
        return this.executeIf(statement);
      case "While":
        return this.executeWhile(statement);
      case "For":
        return this.executeFor(statement);
      case "FunDecl":
        return this.executeFunDecl(statement);
      case "Return":
        return this.executeReturn(statement);
      case "ClassDecl":
        return this.executeClassDecl(statement);
      case "Import":
        return this.executeImport(statement);
      case "Break":
        throw new BreakError();
      case "Continue":
        throw new ContinueError();
    }
  }

  private executeVarDecl(statement: VariableDeclaration): SValue {
    let value: SValue = makeNull();
    if (statement.value !== null) {
      value = this.evaluate(statement.value);
    }
    this.env.define(statement.name.lexeme, value);
    if (statement.isConst) {
      (this.env as any).markConst(statement.name.lexeme);
    }
    return value;
  }

  private executeBlock(block: BlockStatement): SValue {
    const previous = this.env;
    this.env = new Environment(previous);
    try {
      let value: SValue = makeNull();
      for (const statement of block.statements) {
        value = this.execute(statement);
      }
      return value;
    } finally {
      this.env = previous;
    }
  }

  private executeIf(statement: Extract<Statement, { kind: "If" }>): SValue {
    if (this.isTruthy(this.evaluate(statement.condition))) {
      return this.execute(statement.thenBranch);
    }
    if (statement.elseBranch !== null) {
      return this.execute(statement.elseBranch);
    }
    return makeNull();
  }

  private executeWhile(statement: Extract<Statement, { kind: "While" }>): SValue {
    let value: SValue = makeNull();
    while (this.isTruthy(this.evaluate(statement.condition))) {
      try {
        value = this.execute(statement.body);
      } catch (error) {
        if (error instanceof BreakError) break;
        if (error instanceof ContinueError) continue;
        throw error;
      }
    }
    return value;
  }

  private executeFor(statement: Extract<Statement, { kind: "For" }>): SValue {
    const iterable = this.evaluate(statement.iterable);
    const items = this.asArray(iterable, statement.iterable);

    let value: SValue = makeNull();
    const loopEnv = new Environment(this.env);
    try {
      this.env = loopEnv;
      for (const item of items) {
        loopEnv.define(statement.variable.lexeme, item);
        try {
          value = this.execute(statement.body);
        } catch (error) {
          if (error instanceof BreakError) break;
          if (error instanceof ContinueError) continue;
          throw error;
        }
      }
    } finally {
      this.env = loopEnv.enclosing ?? this.env;
    }
    return value;
  }

  private executeFunDecl(statement: Extract<Statement, { kind: "FunDecl" }>): SValue {
    const suFunction: SFunction = {
      type: "function",
      name: statement.name.lexeme,
      arity: statement.params.length,
      params: statement.params,
      body: statement.body,
      closure: this.env,
      declaration: statement
    };
    this.env.define(statement.name.lexeme, suFunction);
    return makeNull();
  }

  private executeReturn(statement: Extract<Statement, { kind: "Return" }>): SValue {
    let value: SValue = makeNull();
    if (statement.value !== null) {
      value = this.evaluate(statement.value);
    }
    throw new ReturnError(value);
  }

  private executeClassDecl(statement: Extract<Statement, { kind: "ClassDecl" }>): SValue {
    const methods = new Map<string, SFunction>();
    for (const method of statement.methods) {
      const suFunction: SFunction = {
        type: "function",
        name: method.name.lexeme,
        arity: method.params.length,
        params: method.params,
        body: method.body,
        closure: this.env,
        declaration: statement as unknown as FunctionDeclaration
      };
      methods.set(method.name.lexeme, suFunction);
    }
    const klass: SClass = { type: "class", name: statement.name.lexeme, methods, superclass: null };
    this.env.define(statement.name.lexeme, klass);
    return makeNull();
  }

  private executeImport(statement: Extract<Statement, { kind: "Import" }>): SValue {
    const moduleName = this.stripQuotes(statement.module.lexeme);
    const importerDir = null;
    let exports: Record<string, SValue> | null = null;

    if (this.resolveModule) {
      exports = this.resolveModule(moduleName, importerDir);
    }
    if (exports === null) {
      // Attempt to load a .su module file relative to the current working directory.
      exports = this.loadFileModule(moduleName);
    }
    if (exports === null) {
      throw new RuntimeError(
        `Cannot resolve module: ${moduleName}`,
        statement.module.line,
        statement.module.column
      );
    }

    const exportsObject = makeObject(Object.entries(exports));
    const bindName = statement.name ? statement.name.lexeme : "default";
    this.env.define(bindName, exportsObject);
    return exportsObject;
  }

  /* ------------------------------------------------------------------ */
  // Expression evaluation
  /* ------------------------------------------------------------------ */

  private evaluate(expression: Expression): SValue {
    switch (expression.kind) {
      case "Literal":
        return this.evaluateLiteral(expression);
      case "Binary":
        return this.evaluateBinary(expression);
      case "Unary":
        return this.evaluateUnary(expression);
      case "Variable":
        return this.evaluateVariable(expression);
      case "Assignment":
        return this.evaluateAssignment(expression);
      case "Call":
        return this.evaluateCall(expression);
      case "Range":
        return this.evaluateRange(expression);
      case "Array":
        return this.evaluateArray(expression);
      case "Object":
        return this.evaluateObject(expression);
      case "Member":
        return this.evaluateMember(expression);
      case "Function":
        return this.evaluateFunction(expression);
    }
  }

  private evaluateLiteral(expression: Extract<Expression, { kind: "Literal" }>): SValue {
    const { value } = expression;
    if (value === null) return makeNull();
    if (typeof value === "number") return makeNumber(value);
    if (typeof value === "string") return makeString(value);
    return makeBoolean(value);
  }

  private evaluateBinary(expression: Extract<Expression, { kind: "Binary" }>): SValue {
    const left = this.evaluate(expression.left);
    const right = this.evaluate(expression.right);
    const op = expression.operator.lexeme;

    switch (op) {
      case "+":
        if (isNumber(left) && isNumber(right)) return makeNumber(left.value + right.value);
        if (isString(left) && isString(right)) return makeString(left.value + right.value);
        if (isString(left)) return makeString(left.value + this.stringify(right));
        throw new RuntimeError("Unsupported operands for +", expression.operator.line, expression.operator.column);
      case "-":
        this.checkNumberOperand(expression.operator, left);
        this.checkNumberOperand(expression.operator, right);
        return makeNumber((left as SNumber).value - (right as SNumber).value);
      case "*":
        this.checkNumberOperand(expression.operator, left);
        this.checkNumberOperand(expression.operator, right);
        return makeNumber((left as SNumber).value * (right as SNumber).value);
      case "/":
        this.checkNumberOperand(expression.operator, left);
        this.checkNumberOperand(expression.operator, right);
        const divisor = (right as SNumber).value;
        if (divisor === 0) {
          throw new RuntimeError("Division by zero.", expression.operator.line, expression.operator.column);
        }
        return makeNumber((left as SNumber).value / divisor);
      case "%":
        this.checkNumberOperand(expression.operator, left);
        this.checkNumberOperand(expression.operator, right);
        return makeNumber((left as SNumber).value % (right as SNumber).value);
      case "**":
        this.checkNumberOperand(expression.operator, left);
        this.checkNumberOperand(expression.operator, right);
        return makeNumber(Math.pow((left as SNumber).value, (right as SNumber).value));
      case "==":
        return makeBoolean(this.isEqual(left, right));
      case "!=":
        return makeBoolean(!this.isEqual(left, right));
      case ">":
        return this.compare(left, right, (a, b) => a > b);
      case ">=":
        return this.compare(left, right, (a, b) => a >= b);
      case "<":
        return this.compare(left, right, (a, b) => a < b);
      case "<=":
        return this.compare(left, right, (a, b) => a <= b);
      default:
        throw new RuntimeError(`Unknown operator: ${op}`, expression.operator.line, expression.operator.column);
    }
  }

  private evaluateUnary(expression: Extract<Expression, { kind: "Unary" }>): SValue {
    const right = this.evaluate(expression.right);
    const op = expression.operator.lexeme;
    if (op === "-") {
      this.checkNumberOperand(expression.operator, right);
      return makeNumber(-(right as SNumber).value);
    }
    if (op === "!") {
      return makeBoolean(!this.isTruthy(right));
    }
    throw new RuntimeError(`Unknown unary operator: ${op}`, expression.operator.line, expression.operator.column);
  }

  private evaluateVariable(expression: Extract<Expression, { kind: "Variable" }>): SValue {
    const distance = this.locals.get(expression);
    if (distance !== undefined) {
      return this.env.getAt(distance, expression.name.lexeme);
    }
    return this.env.get(expression.name);
  }

  private evaluateAssignment(expression: Extract<Expression, { kind: "Assignment" }>): SValue {
    const value = this.evaluate(expression.value);

    if (expression.object !== null) {
      // Member assignment: object.property = value
      const object = this.evaluate(expression.object);
      const key = expression.computed
        ? this.stringify(this.evaluate(expression.property as Expression))
        : (expression.property as Token).lexeme;

      if (isInstance(object)) {
        object.fields.set(key, value);
      } else if (isObject(object)) {
        object.properties.set(key, value);
      } else {
        throw new RuntimeError(
          "Cannot set property on non-object value.",
          expression.location.line,
          expression.location.column
        );
      }
      return value;
    }

    // Variable assignment.
    const nameToken = expression.name as Token;
    const name = nameToken.lexeme;
    const distance = this.locals.get(expression as unknown as Expression);
    if (distance !== undefined) {
      if ((this.env as any).isConst?.(name)) {
        throw new RuntimeError("Assignment to constant variable.", nameToken.line, nameToken.column);
      }
      this.env.assignAt(distance, nameToken, value);
    } else {
      if ((this.env as any).isConst?.(name)) {
        throw new RuntimeError("Assignment to constant variable.", nameToken.line, nameToken.column);
      }
      this.env.assign(nameToken, value);
    }
    return value;
  }

  private evaluateCall(expression: Extract<Expression, { kind: "Call" }>): SValue {
    const callee = this.evaluate(expression.callee);
    const args = expression.arguments.map((arg) => this.evaluate(arg));

    if (callee.type === "native") {
      if (callee.arity !== -1 && args.length !== callee.arity) {
        throw new RuntimeError(
          `Expected ${callee.arity} arguments but got ${args.length}.`,
          expression.location.line,
          expression.location.column
        );
      }
      return callee.call(args);
    }

    if (callee.type === "function") {
      if (callee.arity !== -1 && args.length !== callee.arity) {
        throw new RuntimeError(
          `Expected ${callee.arity} arguments but got ${args.length}.`,
          expression.location.line,
          expression.location.column
        );
      }
      return this.callUserFunction(callee, args, expression.location);
    }

    if (isClass(callee)) {
      return this.constructClass(callee, args, expression.location);
    }

    throw new RuntimeError("Can only call functions and classes.", expression.location.line, expression.location.column);
  }

  /** Call a user-defined SuLang function with a fresh lexical scope. */
  private callUserFunction(func: SFunction, args: SValue[], location: { line: number; column: number }): SValue {
    const callEnv = new Environment(func.closure);
    for (let i = 0; i < func.params.length; i++) {
      callEnv.define(func.params[i].lexeme, args[i] ?? makeNull());
    }

    const previous = this.env;
    this.env = callEnv;
    try {
      this.execute(func.body);
    } catch (error) {
      if (error instanceof ReturnError) {
        return error.value ?? makeNull();
      }
      throw error;
    } finally {
      this.env = previous;
    }
    return makeNull();
  }

  /** Construct a class instance, running `init` if present. */
  private constructClass(klass: SClass, args: SValue[], location: { line: number; column: number }): SValue {
    const instance: SInstance = { type: "instance", klass, fields: new Map() };
    const init = klass.methods.get("init");
    if (init) {
      const initEnv = new Environment(init.closure);
      initEnv.define("this", instance);
      for (let i = 0; i < init.params.length; i++) {
        initEnv.define(init.params[i].lexeme, args[i] ?? makeNull());
      }
      const previous = this.env;
      this.env = initEnv;
      try {
        this.execute(init.body);
        // `init` implicitly returns the instance; an explicit return is ignored.
      } catch (error) {
        if (error instanceof ReturnError) {
          // swallowed: constructors return the instance
        } else {
          throw error;
        }
      } finally {
        this.env = previous;
      }
    }
    return instance;
  }

  private evaluateRange(expression: Extract<Expression, { kind: "Range" }>): SValue {
    const start = this.asNumber(this.evaluate(expression.start), expression.start).value;
    const end = this.asNumber(this.evaluate(expression.end), expression.end).value;
    const items: SValue[] = [];
    if (start <= end) {
      for (let i = start; i <= end; i++) items.push(makeNumber(i));
    } else {
      for (let i = start; i >= end; i--) items.push(makeNumber(i));
    }
    return makeArray(items);
  }

  private evaluateArray(expression: Extract<Expression, { kind: "Array" }>): SValue {
    return makeArray(expression.elements.map((e) => this.evaluate(e)));
  }

  private evaluateObject(expression: Extract<Expression, { kind: "Object" }>): SValue {
    const properties: [string, SValue][] = [];
    for (const prop of expression.properties) {
      properties.push([prop.name, this.evaluate(prop.value)]);
    }
    return makeObject(properties);
  }

  private evaluateMember(expression: Extract<Expression, { kind: "Member" }>): SValue {
    const object = this.evaluate(expression.object);
    const key = expression.computed
      ? this.stringify(this.evaluate(expression.property as Expression))
      : (expression.property as Token).lexeme;

    if (isInstance(object)) {
      if (object.fields.has(key)) return object.fields.get(key)!;
      const method = object.klass.methods.get(key);
      if (method) return this.bindMethod(method, object);
      throw new RuntimeError(
        `Undefined property: ${key}`,
        expression.property ? (expression.property as Token).line : 0,
        expression.property ? (expression.property as Token).column : 0
      );
    }

    if (isArray(object)) {
      // Array member access: .length, indexed access arr[i], or bound methods.
      if (key === "length") {
        return makeNumber(object.items.length);
      }
      const index = Number(key);
      if (Number.isInteger(index) && index >= 0 && index < object.items.length) {
        return object.items[index];
      }
      const method = this.arrayMethod(object, key);
      if (method) return method;
      throw new RuntimeError(
        `Undefined property: ${key}`,
        expression.property ? (expression.property as Token).line : 0,
        expression.property ? (expression.property as Token).column : 0
      );
    }

    if (isObject(object)) {
      if (object.properties.has(key)) return object.properties.get(key)!;
      throw new RuntimeError(
        `Undefined property: ${key}`,
        expression.property ? (expression.property as Token).line : 0,
        expression.property ? (expression.property as Token).column : 0
      );
    }

    throw new RuntimeError(
      "Cannot access property on non-object value.",
      expression.property ? (expression.property as Token).line : 0,
      expression.property ? (expression.property as Token).column : 0
    );
  }

  private evaluateFunction(expression: Extract<Expression, { kind: "Function" }>): SValue {
    return {
      type: "function",
      name: "<lambda>",
      arity: expression.params.length,
      params: expression.params,
      body: expression.body,
      closure: this.env,
      declaration: expression as unknown as FunctionDeclaration
    };
  }

  /* ------------------------------------------------------------------ */
  // Helpers
  /* ------------------------------------------------------------------ */

  private isTruthy(value: SValue): boolean {
    if (isNull(value)) return false;
    if (isBoolean(value)) return value.value;
    return true;
  }

  private isEqual(left: SValue, right: SValue): boolean {
    if (left.type !== right.type) return false;
    if (isNull(left)) return true;
    if (isNumber(left) && isNumber(right)) return left.value === right.value;
    if (isString(left) && isString(right)) return left.value === right.value;
    if (isBoolean(left) && isBoolean(right)) return left.value === right.value;
    // Arrays, objects, functions, classes, instances compare by reference.
    return left === right;
  }

  private compare(left: SValue, right: SValue, fn: (a: number, b: number) => boolean): SValue {
    if (!isNumber(left) || !isNumber(right)) {
      throw new RuntimeError("Operands must be numbers.", 0, 0);
    }
    return makeBoolean(fn(left.value, right.value));
  }

  private checkNumberOperand(operator: Token, operand: SValue): void {
    if (!isNumber(operand)) {
      throw new RuntimeError("Operand must be a number.", operator.line, operator.column);
    }
  }

  private asNumber(value: SValue, where: Expression): SNumber {
    if (!isNumber(value)) {
      throw new RuntimeError("Expected a number.", where.location.line, where.location.column);
    }
    return value;
  }

  private asArray(value: SValue, where: Expression): SValue[] {
    if (isArray(value)) return value.items;
    throw new RuntimeError("Expected an array.", where.location.line, where.location.column);
  }

  private stringify(value: SValue): string {
    if (isNull(value)) return "null";
    if (isBoolean(value)) return value.value ? "true" : "false";
    if (isNumber(value)) return String(value.value);
    if (isString(value)) return value.value;
    if (isArray(value)) return `[${value.items.map((i) => this.stringify(i)).join(", ")}]`;
    if (isObject(value)) return `{${Array.from(value.properties.entries()).map(([k, v]) => `${k}: ${this.stringify(v)}`).join(", ")}}`;
    if (isFunction(value)) return `<function ${value.name}>`;
    if (isClass(value)) return `<class ${value.name}>`;
    if (isInstance(value)) return `<${value.klass.name} instance>`;
    return String(value);
  }

  private bindMethod(method: SFunction, instance: SInstance): SFunction {
    const bound: SFunction = {
      ...method,
      closure: new Environment(method.closure)
    };
    bound.closure.define("this", instance);
    return bound;
  }

  /** Returns a bound native method for an array, or null if unknown. */
  private arrayMethod(array: Extract<SValue, { type: "array" }>, key: string): SNativeFunction | null {
    const items = array.items;
    const callFunc = (func: SValue, item: SValue): SValue => {
      if (func.type === "native") {
        return func.call([item]);
      }
      if (func.type === "function") {
        return this.callUserFunction(func, [item], { line: 0, column: 0 });
      }
      throw new RuntimeError("Expected a function.", 0, 0);
    };

    switch (key) {
      case "push":
        return makeNativeFunction("push", 1, (args) => {
          items.push(args[0]);
          return makeNull();
        });
      case "pop":
        return makeNativeFunction("pop", 0, () => items.pop() ?? makeNull());
      case "map": {
        return makeNativeFunction("map", 1, (args) => {
          const fn = args[0];
          return makeArray(items.map((item) => callFunc(fn, item)));
        });
      }
      case "filter": {
        return makeNativeFunction("filter", 1, (args) => {
          const fn = args[0];
          return makeArray(items.filter((item) => this.isTruthy(callFunc(fn, item))));
        });
      }
      case "reduce": {
        return makeNativeFunction("reduce", 2, (args) => {
          const fn = args[0];
          let accumulator = args[1];
          for (const item of items) {
            if (fn.type === "native") {
              accumulator = fn.call([accumulator, item]);
            } else if (fn.type === "function") {
              accumulator = this.callUserFunction(fn, [accumulator, item], {
                line: 0,
                column: 0
              });
            } else {
              throw new RuntimeError("Expected a function.", 0, 0);
            }
          }
          return accumulator;
        });
      }
    }
    return null;
  }

  private stripQuotes(moduleName: string): string {
    if ((moduleName.startsWith('"') && moduleName.endsWith('"')) ||
        (moduleName.startsWith("'") && moduleName.endsWith("'"))) {
      return moduleName.slice(1, -1);
    }
    return moduleName;
  }

  private loadFileModule(moduleName: string): Record<string, SValue> | null {
    // Built-in stdlib modules are resolved by the embedder (CLI). This is a
    // fallback for file-based .su modules; without a filesystem hook we return
    // null so the embedder can report a clear error.
    return null;
  }

  /* ------------------------------------------------------------------ */
  // Built-in globals
  /* ------------------------------------------------------------------ */

  private defineGlobals(): void {
    const print = makeNativeFunction("print", -1, (args) => {
      this.outputSink(this.stringifyArgs(args) + "\n");
      return makeNull();
    });
    const println = makeNativeFunction("println", -1, (args) => {
      this.outputSink(this.stringifyArgs(args) + "\n");
      return makeNull();
    });
    const input = makeNativeFunction("input", 1, (args) => {
      const prompt = this.stringify(args[0]);
      let answer = "";
      if (this.inputProvider) {
        answer = this.inputProvider(prompt);
      } else {
        throw new RuntimeError("input() is not available in this context.", 0, 0);
      }
      return makeString(answer);
    });

    this.globals.define("print", print);
    this.globals.define("println", println);
    this.globals.define("input", input);
  }

  private stringifyArgs(args: SValue[]): string {
    return args.map((a) => this.stringify(a)).join(" ");
  }
}
