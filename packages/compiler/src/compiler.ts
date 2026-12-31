import type {
  AssignmentExpression,
  BlockStatement,
  ClassDeclaration,
  Expression,
  ForStatement,
  FunctionDeclaration,
  FunctionExpression,
  Statement,
  TryStatement,
  VariableDeclaration
} from "@su-lang/ast";
import {
  addConstant,
  createChunk,
  OpCode,
  type BytecodeChunk,
  type CompiledFunction,
  type UpvalueDescriptor
} from "./opcodes.ts";

interface Local {
  name: string;
  depth: number;
  isConst: boolean;
  isCaptured: boolean;
}

interface LoopContext {
  startIp: number;
  continueIp: number | null;
  continuePatches: number[];
  breakPatches: number[];
  scopeDepth: number;
  handlerDepth: number;
}

interface CompilerContext {
  enclosing: CompilerContext | null;
  fn: CompiledFunction;
  locals: Local[];
  upvalues: UpvalueDescriptor[];
  scopeDepth: number;
  handlerDepth: number;
  loops: LoopContext[];
}

export class CompileError extends Error {
  readonly line: number;
  readonly column: number;

  constructor(message: string, line: number, column: number) {
    super(message);
    this.name = "CompileError";
    this.line = line;
    this.column = column;
  }
}

/**
 * Compiles a validated SuLang AST into serializable stack-VM bytecode.
 *
 * Uses lexical locals + heap-boxed upvalues for closures, proper per-iteration
 * closing for `for` loops, and exception handler stacks for `try`/`catch`.
 */
export class BytecodeCompiler {
  private ctx: CompilerContext;
  private tempCounter = 0;

  constructor(name = "<script>") {
    this.ctx = this.createContext(null, name, 0, [], false, false);
  }

  compile(statements: Statement[]): CompiledFunction {
    for (const stmt of statements) {
      this.compileStatement(stmt);
    }
    this.emit(OpCode.OP_NULL, { line: 0, column: 0 });
    this.emit(OpCode.OP_RETURN, { line: 0, column: 0 });
    this.ctx.fn.upvalues = this.ctx.upvalues;
    return this.ctx.fn;
  }

  private createContext(
    enclosing: CompilerContext | null,
    name: string,
    arity: number,
    params: string[],
    isMethod: boolean,
    isInitializer: boolean
  ): CompilerContext {
    const locals: Local[] = [];
    // Slot 0 holds the callee / `this` binding for every function frame.
    locals.push({
      name: isMethod ? "this" : "",
      depth: 0,
      isConst: isMethod,
      isCaptured: false
    });
    return {
      enclosing,
      fn: {
        kind: "function",
        name,
        arity,
        params,
        isMethod,
        isInitializer,
        upvalues: [],
        chunk: createChunk(name)
      },
      locals,
      upvalues: [],
      scopeDepth: 0,
      handlerDepth: 0,
      loops: []
    };
  }

  private get chunk(): BytecodeChunk {
    return this.ctx.fn.chunk;
  }

  private emit(op: OpCode, loc: { line: number; column: number }, arg?: number, arg2?: number): number {
    this.chunk.code.push({ op, arg, arg2, line: loc.line, column: loc.column });
    return this.chunk.code.length - 1;
  }

  private emitConstant(value: string | number | boolean | null, loc: { line: number; column: number }): void {
    const idx = addConstant(this.chunk, value);
    this.emit(OpCode.OP_CONSTANT, loc, idx);
  }

  private emitJump(op: OpCode, loc: { line: number; column: number }): number {
    return this.emit(op, loc, 0);
  }

  private patchJump(index: number, target = this.chunk.code.length): void {
    this.chunk.code[index].arg = target;
  }

  private emitLoop(targetIp: number, loc: { line: number; column: number }): void {
    this.emit(OpCode.OP_LOOP, loc, targetIp);
  }

  private beginScope(): void {
    this.ctx.scopeDepth++;
  }

  private endScope(loc: { line: number; column: number }): void {
    this.ctx.scopeDepth--;
    while (
      this.ctx.locals.length > 0 &&
      this.ctx.locals[this.ctx.locals.length - 1].depth > this.ctx.scopeDepth
    ) {
      const local = this.ctx.locals.pop()!;
      if (local.isCaptured) {
        this.emit(OpCode.OP_CLOSE_UPVALUE, loc);
      } else {
        this.emit(OpCode.OP_POP, loc);
      }
    }
  }

  private addLocal(name: string, isConst: boolean): number {
    this.ctx.locals.push({
      name,
      depth: this.ctx.scopeDepth,
      isConst,
      isCaptured: false
    });
    return this.ctx.locals.length - 1;
  }

  private resolveLocal(ctx: CompilerContext, name: string): number {
    for (let i = ctx.locals.length - 1; i >= 0; i--) {
      if (ctx.locals[i].name === name) return i;
    }
    return -1;
  }

  private addUpvalue(ctx: CompilerContext, index: number, isLocal: boolean): number {
    for (let i = 0; i < ctx.upvalues.length; i++) {
      if (ctx.upvalues[i].index === index && ctx.upvalues[i].isLocal === isLocal) {
        return i;
      }
    }
    ctx.upvalues.push({ isLocal, index });
    return ctx.upvalues.length - 1;
  }

  private resolveUpvalue(ctx: CompilerContext, name: string): number {
    if (ctx.enclosing === null) return -1;
    const local = this.resolveLocal(ctx.enclosing, name);
    if (local !== -1) {
      ctx.enclosing.locals[local].isCaptured = true;
      return this.addUpvalue(ctx, local, true);
    }
    const upvalue = this.resolveUpvalue(ctx.enclosing, name);
    if (upvalue !== -1) {
      return this.addUpvalue(ctx, upvalue, false);
    }
    return -1;
  }

  private emitPopLocalsToDepth(targetDepth: number, loc: { line: number; column: number }): void {
    for (let i = this.ctx.locals.length - 1; i >= 0 && this.ctx.locals[i].depth > targetDepth; i--) {
      if (this.ctx.locals[i].isCaptured) {
        this.emit(OpCode.OP_CLOSE_UPVALUE, loc);
      } else {
        this.emit(OpCode.OP_POP, loc);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  // Statements
  /* ------------------------------------------------------------------ */

  private compileStatement(stmt: Statement): void {
    switch (stmt.kind) {
      case "VarDecl":
        this.compileVarDecl(stmt);
        break;
      case "Block":
        this.beginScope();
        for (const inner of stmt.statements) this.compileStatement(inner);
        this.endScope(stmt.location);
        break;
      case "Expression":
        this.compileExpression(stmt.expression);
        this.emit(OpCode.OP_POP, stmt.location);
        break;
      case "If": {
        this.compileExpression(stmt.condition);
        const thenJump = this.emitJump(OpCode.OP_JUMP_IF_FALSE, stmt.location);
        this.emit(OpCode.OP_POP, stmt.location);
        this.compileStatement(stmt.thenBranch);
        const elseJump = this.emitJump(OpCode.OP_JUMP, stmt.location);
        this.patchJump(thenJump);
        this.emit(OpCode.OP_POP, stmt.location);
        if (stmt.elseBranch) {
          this.compileStatement(stmt.elseBranch);
        }
        this.patchJump(elseJump);
        break;
      }
      case "While": {
        const startIp = this.chunk.code.length;
        const loop: LoopContext = {
          startIp,
          continueIp: startIp,
          continuePatches: [],
          breakPatches: [],
          scopeDepth: this.ctx.scopeDepth,
          handlerDepth: this.ctx.handlerDepth
        };
        this.ctx.loops.push(loop);

        this.compileExpression(stmt.condition);
        const exitJump = this.emitJump(OpCode.OP_JUMP_IF_FALSE, stmt.location);
        this.emit(OpCode.OP_POP, stmt.location);
        this.compileStatement(stmt.body);
        this.emitLoop(startIp, stmt.location);
        this.patchJump(exitJump);
        this.emit(OpCode.OP_POP, stmt.location);

        for (const p of loop.breakPatches) this.patchJump(p);
        this.ctx.loops.pop();
        break;
      }
      case "For":
        this.compileFor(stmt);
        break;
      case "FunDecl":
        this.compileFunDecl(stmt);
        break;
      case "Return": {
        for (let i = 0; i < this.ctx.handlerDepth; i++) {
          this.emit(OpCode.OP_POP_HANDLER, stmt.location);
        }
        if (this.ctx.fn.isInitializer) {
          if (stmt.value) {
            this.compileExpression(stmt.value);
            this.emit(OpCode.OP_POP, stmt.location);
          }
          this.emit(OpCode.OP_GET_LOCAL, stmt.location, 0);
        } else if (stmt.value) {
          this.compileExpression(stmt.value);
        } else {
          this.emit(OpCode.OP_NULL, stmt.location);
        }
        this.emit(OpCode.OP_RETURN, stmt.location);
        break;
      }
      case "ClassDecl":
        this.compileClassDecl(stmt);
        break;
      case "Import": {
        const modIdx = addConstant(this.chunk, stmt.module.lexeme);
        this.emit(OpCode.OP_IMPORT, stmt.location, modIdx);
        const bindName = stmt.name ? stmt.name.lexeme : "default";
        this.emitDefineVariable(bindName, false, stmt.location);
        break;
      }
      case "Try":
        this.compileTry(stmt);
        break;
      case "Throw":
        this.compileExpression(stmt.value);
        this.emit(OpCode.OP_THROW, stmt.location);
        break;
      case "Break": {
        const loop = this.ctx.loops[this.ctx.loops.length - 1];
        if (!loop) {
          throw new CompileError("Cannot use 'break' outside of a loop.", stmt.location.line, stmt.location.column);
        }
        for (let i = loop.handlerDepth; i < this.ctx.handlerDepth; i++) {
          this.emit(OpCode.OP_POP_HANDLER, stmt.location);
        }
        this.emitPopLocalsToDepth(loop.scopeDepth, stmt.location);
        loop.breakPatches.push(this.emitJump(OpCode.OP_JUMP, stmt.location));
        break;
      }
      case "Continue": {
        const loop = this.ctx.loops[this.ctx.loops.length - 1];
        if (!loop) {
          throw new CompileError("Cannot use 'continue' outside of a loop.", stmt.location.line, stmt.location.column);
        }
        for (let i = loop.handlerDepth; i < this.ctx.handlerDepth; i++) {
          this.emit(OpCode.OP_POP_HANDLER, stmt.location);
        }
        this.emitPopLocalsToDepth(loop.scopeDepth, stmt.location);
        if (loop.continueIp !== null) {
          this.emitLoop(loop.continueIp, stmt.location);
        } else {
          loop.continuePatches.push(this.emitJump(OpCode.OP_JUMP, stmt.location));
        }
        break;
      }
    }
  }

  private emitDefineVariable(name: string, isConst: boolean, loc: { line: number; column: number }): void {
    if (this.ctx.scopeDepth === 0) {
      const nameIdx = addConstant(this.chunk, name);
      this.emit(OpCode.OP_DEFINE_GLOBAL, loc, nameIdx, isConst ? 1 : 0);
    } else {
      this.addLocal(name, isConst);
    }
  }

  private compileVarDecl(stmt: VariableDeclaration): void {
    if (this.ctx.scopeDepth > 0) {
      // Compile initializer first; result lands directly in the new local slot.
      if (stmt.value) {
        this.compileExpression(stmt.value);
      } else {
        this.emit(OpCode.OP_NULL, stmt.location);
      }
      this.addLocal(stmt.name.lexeme, stmt.isConst);
      return;
    }

    if (stmt.value) {
      this.compileExpression(stmt.value);
    } else {
      this.emit(OpCode.OP_NULL, stmt.location);
    }
    this.emitDefineVariable(stmt.name.lexeme, stmt.isConst, stmt.location);
  }

  private compileFor(stmt: ForStatement): void {
    const loc = stmt.location;
    this.beginScope(); // hidden $iter and $idx scope

    const iterName = `$iter_${this.tempCounter++}`;
    const idxName = `$idx_${this.tempCounter++}`;
    this.compileExpression(stmt.iterable);
    this.emit(OpCode.OP_TO_ITER, loc);
    const iterSlot = this.addLocal(iterName, true);

    this.emitConstant(0, loc);
    const idxSlot = this.addLocal(idxName, false);

    const loopStart = this.chunk.code.length;
    const lenIdx = addConstant(this.chunk, "length");
    this.emit(OpCode.OP_GET_LOCAL, loc, idxSlot);
    this.emit(OpCode.OP_GET_LOCAL, loc, iterSlot);
    this.emit(OpCode.OP_GET_PROPERTY, loc, lenIdx);
    this.emit(OpCode.OP_LESS, loc);
    const exitJump = this.emitJump(OpCode.OP_JUMP_IF_FALSE, loc);
    this.emit(OpCode.OP_POP, loc);

    // Fresh per-iteration scope for loop variable so closures capture each iteration's copy.
    this.beginScope();
    this.emit(OpCode.OP_GET_LOCAL, loc, iterSlot);
    this.emit(OpCode.OP_GET_LOCAL, loc, idxSlot);
    this.emit(OpCode.OP_GET_INDEX, loc);
    this.addLocal(stmt.variable.lexeme, false);

    const loop: LoopContext = {
      startIp: loopStart,
      continueIp: null,
      continuePatches: [],
      breakPatches: [],
      scopeDepth: this.ctx.scopeDepth,
      handlerDepth: this.ctx.handlerDepth
    };
    this.ctx.loops.push(loop);

    if (stmt.body.kind === "Block") {
      this.beginScope();
      for (const inner of stmt.body.statements) this.compileStatement(inner);
      this.endScope(loc);
    } else {
      this.compileStatement(stmt.body);
    }

    const continueTarget = this.chunk.code.length;
    for (const p of loop.continuePatches) this.patchJump(p, continueTarget);

    // Close loop variable slot (if captured) before advancing to next iteration.
    this.endScope(loc);

    // Increment hidden index.
    this.emit(OpCode.OP_GET_LOCAL, loc, idxSlot);
    this.emitConstant(1, loc);
    this.emit(OpCode.OP_ADD, loc);
    this.emit(OpCode.OP_SET_LOCAL, loc, idxSlot);
    this.emit(OpCode.OP_POP, loc);
    this.emitLoop(loopStart, loc);

    this.patchJump(exitJump);
    this.emit(OpCode.OP_POP, loc);

    const breakTarget = this.chunk.code.length;
    for (const p of loop.breakPatches) this.patchJump(p, breakTarget);
    this.ctx.loops.pop();

    this.endScope(loc); // pop $idx and $iter
  }

  private compileFunDecl(stmt: FunctionDeclaration): void {
    const fnName = stmt.name.lexeme;
    if (this.ctx.scopeDepth > 0) {
      // Declare before compiling body so local recursion captures itself cleanly.
      const slot = this.addLocal(fnName, false);
      this.emit(OpCode.OP_NULL, stmt.location);
      const compiled = this.compileFunctionBody(
        fnName,
        stmt.params.map((p) => p.lexeme),
        stmt.body,
        false,
        false,
        stmt.location
      );
      const fnIdx = addConstant(this.chunk, compiled);
      this.emit(OpCode.OP_CLOSURE, stmt.location, fnIdx);
      this.emit(OpCode.OP_SET_LOCAL, stmt.location, slot);
      this.emit(OpCode.OP_POP, stmt.location);
      return;
    }

    const compiled = this.compileFunctionBody(
      fnName,
      stmt.params.map((p) => p.lexeme),
      stmt.body,
      false,
      false,
      stmt.location
    );
    const fnIdx = addConstant(this.chunk, compiled);
    this.emit(OpCode.OP_CLOSURE, stmt.location, fnIdx);
    this.emitDefineVariable(fnName, false, stmt.location);
  }

  private compileFunctionBody(
    name: string,
    params: string[],
    body: BlockStatement,
    isMethod: boolean,
    isInitializer: boolean,
    loc: { line: number; column: number }
  ): CompiledFunction {
    const previous = this.ctx;
    this.ctx = this.createContext(previous, name, params.length, params, isMethod, isInitializer);
    this.beginScope();
    for (const param of params) {
      this.addLocal(param, false);
    }
    for (const stmt of body.statements) {
      this.compileStatement(stmt);
    }
    if (isInitializer) {
      this.emit(OpCode.OP_GET_LOCAL, loc, 0);
    } else {
      this.emit(OpCode.OP_NULL, loc);
    }
    this.emit(OpCode.OP_RETURN, loc);

    const compiled = this.ctx.fn;
    compiled.upvalues = this.ctx.upvalues;
    this.ctx = previous;
    return compiled;
  }

  private compileClassDecl(stmt: ClassDeclaration): void {
    const className = stmt.name.lexeme;
    for (const method of stmt.methods) {
      const nameIdx = addConstant(this.chunk, method.name.lexeme);
      this.emit(OpCode.OP_CONSTANT, method.name, nameIdx);
      const isInit = method.name.lexeme === "init";
      const compiled = this.compileFunctionBody(
        `${className}.${method.name.lexeme}`,
        method.params.map((p) => p.lexeme),
        method.body,
        true,
        isInit,
        method.name
      );
      const fnIdx = addConstant(this.chunk, compiled);
      this.emit(OpCode.OP_CLOSURE, method.name, fnIdx);
    }
    const classIdx = addConstant(this.chunk, className);
    this.emit(OpCode.OP_CLASS, stmt.location, classIdx, stmt.methods.length);
    this.emitDefineVariable(className, false, stmt.location);
  }

  private compileTry(stmt: TryStatement): void {
    const handlerPatch = this.emit(OpCode.OP_PUSH_HANDLER, stmt.location, 0, this.ctx.locals.length);
    this.ctx.handlerDepth++;

    this.beginScope();
    for (const inner of stmt.tryBlock.statements) this.compileStatement(inner);
    this.endScope(stmt.location);

    this.ctx.handlerDepth--;
    this.emit(OpCode.OP_POP_HANDLER, stmt.location);
    const skipCatch = this.emitJump(OpCode.OP_JUMP, stmt.location);

    this.patchJump(handlerPatch);
    this.beginScope();
    if (stmt.catchParam) {
      // VM pushes the caught error object onto the stack at entry to catch.
      this.addLocal(stmt.catchParam.lexeme, false);
    } else {
      this.emit(OpCode.OP_POP, stmt.location);
    }
    for (const inner of stmt.catchBlock.statements) this.compileStatement(inner);
    this.endScope(stmt.location);

    this.patchJump(skipCatch);
  }

  /* ------------------------------------------------------------------ */
  // Expressions
  /* ------------------------------------------------------------------ */

  private compileExpression(expr: Expression): void {
    switch (expr.kind) {
      case "Literal":
        if (expr.value === null) this.emit(OpCode.OP_NULL, expr.location);
        else if (expr.value === true) this.emit(OpCode.OP_TRUE, expr.location);
        else if (expr.value === false) this.emit(OpCode.OP_FALSE, expr.location);
        else this.emitConstant(expr.value, expr.location);
        break;
      case "Variable":
        this.compileGetVariable(expr.name.lexeme, expr.location);
        break;
      case "Assignment":
        this.compileAssignment(expr);
        break;
      case "Unary":
        this.compileExpression(expr.right);
        if (expr.operator.lexeme === "-") this.emit(OpCode.OP_NEGATE, expr.operator);
        else this.emit(OpCode.OP_NOT, expr.operator);
        break;
      case "Binary": {
        if (expr.operator.type === "AND") {
          this.compileExpression(expr.left);
          const endJump = this.emitJump(OpCode.OP_JUMP_IF_FALSE, expr.operator);
          this.emit(OpCode.OP_POP, expr.operator);
          this.compileExpression(expr.right);
          this.patchJump(endJump);
          return;
        }
        if (expr.operator.type === "OR") {
          this.compileExpression(expr.left);
          const endJump = this.emitJump(OpCode.OP_JUMP_IF_TRUE, expr.operator);
          this.emit(OpCode.OP_POP, expr.operator);
          this.compileExpression(expr.right);
          this.patchJump(endJump);
          return;
        }
        this.compileExpression(expr.left);
        this.compileExpression(expr.right);
        this.emitBinaryOp(expr.operator.lexeme, expr.operator);
        break;
      }
      case "Call":
        this.compileExpression(expr.callee);
        for (const arg of expr.arguments) this.compileExpression(arg);
        this.emit(OpCode.OP_CALL, expr.location, expr.arguments.length);
        break;
      case "Range":
        this.compileExpression(expr.start);
        this.compileExpression(expr.end);
        this.emit(OpCode.OP_BUILD_RANGE, expr.location);
        break;
      case "Array":
        for (const el of expr.elements) this.compileExpression(el);
        this.emit(OpCode.OP_BUILD_ARRAY, expr.location, expr.elements.length);
        break;
      case "Object":
        for (const prop of expr.properties) {
          this.emitConstant(prop.name, expr.location);
          this.compileExpression(prop.value);
        }
        this.emit(OpCode.OP_BUILD_OBJECT, expr.location, expr.properties.length);
        break;
      case "Member":
        this.compileExpression(expr.object);
        if (expr.computed) {
          this.compileExpression(expr.property as Expression);
          this.emit(OpCode.OP_GET_INDEX, expr.location);
        } else {
          const nameIdx = addConstant(this.chunk, (expr.property as { lexeme: string }).lexeme);
          this.emit(OpCode.OP_GET_PROPERTY, expr.location, nameIdx);
        }
        break;
      case "Function":
        this.compileLambda(expr);
        break;
    }
  }

  private compileLambda(expr: FunctionExpression): void {
    const compiled = this.compileFunctionBody(
      "<lambda>",
      expr.params.map((p) => p.lexeme),
      expr.body,
      false,
      false,
      expr.location
    );
    const fnIdx = addConstant(this.chunk, compiled);
    this.emit(OpCode.OP_CLOSURE, expr.location, fnIdx);
  }

  private compileGetVariable(name: string, loc: { line: number; column: number }): void {
    const local = this.resolveLocal(this.ctx, name);
    if (local !== -1) {
      this.emit(OpCode.OP_GET_LOCAL, loc, local);
      return;
    }
    const upvalue = this.resolveUpvalue(this.ctx, name);
    if (upvalue !== -1) {
      this.emit(OpCode.OP_GET_UPVALUE, loc, upvalue);
      return;
    }
    const nameIdx = addConstant(this.chunk, name);
    this.emit(OpCode.OP_GET_GLOBAL, loc, nameIdx);
  }

  private compileAssignment(expr: AssignmentExpression): void {
    const op = expr.operator?.lexeme ?? "=";
    const isCompound = op !== "=";
    const compoundOp = isCompound ? op.slice(0, -1) : null;

    if (expr.object !== null) {
      if (!isCompound) {
        this.compileExpression(expr.object);
        if (expr.computed) {
          this.compileExpression(expr.property as Expression);
          this.compileExpression(expr.value);
          this.emit(OpCode.OP_SET_INDEX, expr.location);
        } else {
          this.compileExpression(expr.value);
          const nameIdx = addConstant(this.chunk, (expr.property as { lexeme: string }).lexeme);
          this.emit(OpCode.OP_SET_PROPERTY, expr.location, nameIdx);
        }
        return;
      }

      // Compound member assignment: evaluate target (and index) exactly ONCE via temps.
      this.beginScope();
      this.compileExpression(expr.object);
      const objSlot = this.addLocal(`$obj_${this.tempCounter++}`, true);
      if (expr.computed) {
        this.compileExpression(expr.property as Expression);
        const idxSlot = this.addLocal(`$k_${this.tempCounter++}`, true);
        this.emit(OpCode.OP_GET_LOCAL, expr.location, objSlot);
        this.emit(OpCode.OP_GET_LOCAL, expr.location, idxSlot);
        this.emit(OpCode.OP_GET_LOCAL, expr.location, objSlot);
        this.emit(OpCode.OP_GET_LOCAL, expr.location, idxSlot);
        this.emit(OpCode.OP_GET_INDEX, expr.location);
        this.compileExpression(expr.value);
        this.emitBinaryOp(compoundOp!, expr.location);
        this.emit(OpCode.OP_SET_INDEX, expr.location);
        this.unwindCompoundResult(expr.location, 2);
      } else {
        const nameIdx = addConstant(this.chunk, (expr.property as { lexeme: string }).lexeme);
        this.emit(OpCode.OP_GET_LOCAL, expr.location, objSlot);
        this.emit(OpCode.OP_GET_LOCAL, expr.location, objSlot);
        this.emit(OpCode.OP_GET_PROPERTY, expr.location, nameIdx);
        this.compileExpression(expr.value);
        this.emitBinaryOp(compoundOp!, expr.location);
        this.emit(OpCode.OP_SET_PROPERTY, expr.location, nameIdx);
        this.unwindCompoundResult(expr.location, 1);
      }
      this.ctx.scopeDepth--;
      return;
    }

    const name = expr.name!.lexeme;
    if (isCompound) {
      this.compileGetVariable(name, expr.location);
      this.compileExpression(expr.value);
      this.emitBinaryOp(compoundOp!, expr.location);
    } else {
      this.compileExpression(expr.value);
    }

    const local = this.resolveLocal(this.ctx, name);
    if (local !== -1) {
      this.emit(OpCode.OP_SET_LOCAL, expr.location, local);
      return;
    }
    const upvalue = this.resolveUpvalue(this.ctx, name);
    if (upvalue !== -1) {
      this.emit(OpCode.OP_SET_UPVALUE, expr.location, upvalue);
      return;
    }
    const nameIdx = addConstant(this.chunk, name);
    this.emit(OpCode.OP_SET_GLOBAL, expr.location, nameIdx);
  }

  private unwindCompoundResult(loc: { line: number; column: number }, tempCount: number): void {
    // Store result into first temp slot, then pop the expression result and extra temps,
    // leaving the assigned result cleanly on top of the stack.
    const firstTempSlot = this.ctx.locals.length - tempCount;
    this.emit(OpCode.OP_SET_LOCAL, loc, firstTempSlot);
    // Pop the duplicate result left by SET_LOCAL, plus any extra temps beyond the first.
    this.emit(OpCode.OP_POP, loc);
    for (let i = 1; i < tempCount; i++) {
      this.emit(OpCode.OP_POP, loc);
    }
    for (let i = 0; i < tempCount; i++) {
      this.ctx.locals.pop();
    }
  }

  private emitBinaryOp(op: string, loc: { line: number; column: number }): void {
    switch (op) {
      case "+": this.emit(OpCode.OP_ADD, loc); break;
      case "-": this.emit(OpCode.OP_SUB, loc); break;
      case "*": this.emit(OpCode.OP_MUL, loc); break;
      case "/": this.emit(OpCode.OP_DIV, loc); break;
      case "%": this.emit(OpCode.OP_MOD, loc); break;
      case "**": this.emit(OpCode.OP_POW, loc); break;
      case "==": this.emit(OpCode.OP_EQUAL, loc); break;
      case "!=": this.emit(OpCode.OP_NOT_EQUAL, loc); break;
      case ">": this.emit(OpCode.OP_GREATER, loc); break;
      case ">=": this.emit(OpCode.OP_GREATER_EQUAL, loc); break;
      case "<": this.emit(OpCode.OP_LESS, loc); break;
      case "<=": this.emit(OpCode.OP_LESS_EQUAL, loc); break;
      default:
        throw new CompileError(`Unsupported binary operator: ${op}`, loc.line, loc.column);
    }
  }
}
