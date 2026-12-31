/**
 * SuLang core package.
 *
 * Re-exports the complete language pipeline (lexer, AST, parser, semantic
 * analyzer, interpreter, runtime, and standard library) plus convenient
 * end-to-end helpers.
 */

export * from "@su-lang/lexer";
export * from "@su-lang/ast";
export * from "@su-lang/parser";
export * from "@su-lang/runtime";
export * from "@su-lang/stdlib";

import { Lexer, type LexError, type Token } from "@su-lang/lexer";
import type { Statement } from "@su-lang/ast";
import { Parser, type ParseError } from "@su-lang/parser";
import {
  Interpreter,
  SemanticAnalyzer,
  type InterpreterOptions,
  type RuntimeError,
  type SemanticError,
  type SValue
} from "@su-lang/runtime";
import { createResolveModule, type StdlibOptions } from "@su-lang/stdlib";

export interface CheckPipelineResult {
  ok: boolean;
  tokens: Token[];
  statements: Statement[];
  lexErrors: LexError[];
  parseErrors: ParseError[];
  semanticErrors: SemanticError[];
}

export interface RunPipelineOptions extends InterpreterOptions {
  stdlib?: StdlibOptions;
  /** Skip semantic analysis (default: false). */
  skipSemanticCheck?: boolean;
  /** Allow referencing undeclared globals during semantic analysis. */
  allowUndefinedGlobals?: boolean;
}

export interface RunPipelineResult extends CheckPipelineResult {
  output: string;
  value?: SValue;
  runtimeError?: RuntimeError;
}

/**
 * Lex, parse, and semantically analyze SuLang source code without executing it.
 */
export function checkSuLang(
  source: string,
  options: { globals?: Iterable<string>; allowUndefinedGlobals?: boolean } = {}
): CheckPipelineResult {
  const { tokens, errors: lexErrors } = new Lexer(source).scanTokens();
  if (lexErrors.length > 0) {
    return {
      ok: false,
      tokens,
      statements: [],
      lexErrors,
      parseErrors: [],
      semanticErrors: []
    };
  }

  const { statements, errors: parseErrors } = new Parser(tokens).parse();
  if (parseErrors.length > 0) {
    return {
      ok: false,
      tokens,
      statements,
      lexErrors,
      parseErrors,
      semanticErrors: []
    };
  }

  const analyzer = new SemanticAnalyzer({
    globals: options.globals,
    allowUndefinedGlobals: options.allowUndefinedGlobals
  });
  const { errors: semanticErrors } = analyzer.analyze(statements);
  return {
    ok: semanticErrors.length === 0,
    tokens,
    statements,
    lexErrors,
    parseErrors,
    semanticErrors
  };
}

/**
 * Run the full SuLang pipeline: Lexer -> Parser -> SemanticAnalyzer -> Interpreter.
 */
export function runSuLang(source: string, options: RunPipelineOptions = {}): RunPipelineResult {
  const chunks: string[] = [];
  const outputSink = (text: string) => {
    chunks.push(text);
    options.output?.(text);
  };

  const { tokens, errors: lexErrors } = new Lexer(source).scanTokens();
  if (lexErrors.length > 0) {
    return {
      ok: false,
      tokens,
      statements: [],
      lexErrors,
      parseErrors: [],
      semanticErrors: [],
      output: ""
    };
  }

  const { statements, errors: parseErrors } = new Parser(tokens).parse();
  if (parseErrors.length > 0) {
    return {
      ok: false,
      tokens,
      statements,
      lexErrors,
      parseErrors,
      semanticErrors: [],
      output: ""
    };
  }

  const resolveModule =
    options.resolveModule ??
    createResolveModule({
      ...options.stdlib,
      console: options.stdlib?.console ?? {
        output: outputSink,
        input: options.input
      }
    });

  const interpreter = new Interpreter({
    ...options,
    output: outputSink,
    resolveModule
  });

  let semanticErrors: SemanticError[] = [];
  if (!options.skipSemanticCheck) {
    const analyzer = new SemanticAnalyzer({
      globals: interpreter.getGlobalNames(),
      allowUndefinedGlobals: options.allowUndefinedGlobals
    });
    const analysis = analyzer.analyze(statements);
    semanticErrors = analysis.errors;
    if (semanticErrors.length > 0) {
      return {
        ok: false,
        tokens,
        statements,
        lexErrors,
        parseErrors,
        semanticErrors,
        output: ""
      };
    }
    interpreter.applyResolutions(analysis.resolutions);
  }

  const result = interpreter.interpret(statements);
  if (!result.ok) {
    return {
      ok: false,
      tokens,
      statements,
      lexErrors,
      parseErrors,
      semanticErrors,
      output: chunks.join(""),
      runtimeError: result.error
    };
  }

  return {
    ok: true,
    tokens,
    statements,
    lexErrors,
    parseErrors,
    semanticErrors,
    output: chunks.join(""),
    value: result.value
  };
}
