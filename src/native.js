import { BossError } from "./errors.js";
import { loadProgram } from "./compiler.js";
import { checkProgram } from "./checker.js";
import {
  STDLIB_MODULES,
  GLOBAL_FUNCTIONS,
} from "./stdlib.js";

export const NATIVE_MODULES = new Set([
  "text",
  "list",
  "map",
  "math",
  "random",
  "time",
  "date",
  "regex",
  "json",
  "files",
]);

const BROWSER_MODULES = new Set(["page", "game", "web"]);

const BINARY_FUNCS = {
  "+": "b_add",
  "-": "b_sub",
  "*": "b_mul",
  "/": "b_div",
  "%": "b_mod",
  "<": "b_lt",
  "<=": "b_le",
  ">": "b_gt",
  ">=": "b_ge",
};

function cString(value) {
  let out = '"';
  for (const ch of value) {
    const code = ch.codePointAt(0);
    if (ch === "\\") out += "\\\\";
    else if (ch === '"') out += '\\"';
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (code < 0x20 || code === 0x7f) out += `\\${code.toString(8).padStart(3, "0")}`;
    else out += ch;
  }
  return `${out}"`;
}

function numLiteral(value) {
  if (!Number.isFinite(value)) return "0.0";
  let text = String(value);
  if (!text.includes(".") && !text.includes("e") && !text.includes("E")) text += ".0";
  return text;
}

function pad(indent) {
  return " ".repeat(indent);
}

function cName(name) {
  return String(name).replace(/[^A-Za-z0-9_]/g, "_");
}

function cVar(name) {
  return `v_${cName(name)}`;
}

function moduleVarName(index, name) {
  return `m${index}_${cName(name)}`;
}

function funcCName(index, name) {
  return `f_m${index}_${cName(name)}`;
}

function arrayExpr(items, type) {
  if (items.length === 0) return "NULL";
  return `(${type}[]){${items.join(", ")}}`;
}

export class NativeCompiler {
  constructor(modules) {
    this.modules = modules;
    this.infos = [];
    this.tempCount = 0;
    this.scopes = [];
    this.ctx = null;
    this.handlers = 0;
    this.loops = [];
    this.fnName = null;
    this.returnHint = null;
    this.globalDecls = [];
    this.prototypes = [];
    this.functionDefs = [];
    this.initDefs = [];
  }

  buildInfos() {
    for (const module of this.modules) {
      const info = {
        module,
        index: module.index,
        funcs: new Map(),
        vars: new Set(),
        imports: module.imports,
      };
      for (const stmt of module.program.body) {
        const decl = stmt.type === "ExportStmt" ? stmt.declaration : stmt;
        if (decl.type === "FunctionDecl") {
          const requiredCount = decl.params.filter((p) => p.defaultExpr === null).length;
          info.funcs.set(decl.name, {
            name: decl.name,
            cname: funcCName(module.index, decl.name),
            params: decl.params,
            requiredCount,
            returnType: decl.returnType || null,
            decl,
            moduleInfo: info,
          });
        } else if (decl.type === "LetStmt") {
          info.vars.add(decl.name);
        }
      }
      this.infos.push(info);
    }
  }

  locExpr(moduleIndex, loc) {
    const line = loc && loc.line ? loc.line : 1;
    const column = loc && loc.column ? loc.column : 1;
    return `(BLoc){${moduleIndex}, ${line}, ${column}}`;
  }

  fail(module, loc, code, message, hint) {
    throw new BossError(
      message,
      hint,
      { file: module.display, line: (loc && loc.line) || 1, column: (loc && loc.column) || 1 },
      module.source,
      code,
    );
  }

  unsupported(module, loc, code, message, hint) {
    this.fail(module, loc, code, message, hint);
  }

  notSupported(module, loc) {
    this.unsupported(
      module,
      loc,
      "E200",
      "This part of Boss is not supported in a native build yet.",
      "Run this program with plain boss run file.boss instead.",
    );
  }

  functionUnsupported(module, loc) {
    this.unsupported(
      module,
      loc,
      "E202",
      "Native builds cannot make anonymous functions or closures yet.",
      "Run this program with plain boss run file.boss instead. Pass a named top-level function to list.map, list.filter, or list.reduce, or use a plain loop.",
    );
  }

  resolveLocal(name) {
    for (let i = this.scopes.length - 1; i >= 0; i -= 1) {
      if (this.scopes[i].has(name)) return true;
    }
    return false;
  }

  declareLocal(name) {
    if (this.scopes.length > 0) this.scopes[this.scopes.length - 1].add(name);
  }

  withScope(fn) {
    this.scopes.push(new Set());
    try {
      return fn();
    } finally {
      this.scopes.pop();
    }
  }

  nextTemp(prefix) {
    this.tempCount += 1;
    return `${prefix}${this.tempCount}`;
  }

  funcRef(fn) {
    return `b_func(${fn.cname}, ${cString(fn.name)}, ${fn.params.length}, ${fn.requiredCount})`;
  }

  moduleOfInfo(info) {
    return info.module;
  }

  importRecord(moduleInfo, name) {
    if (this.resolveLocal(name)) return null;
    return moduleInfo.imports.get(name) || null;
  }

  compileProperty(node) {
    const moduleInfo = this.ctx.moduleInfo;
    const module = moduleInfo.module;
    if (node.object.type === "Variable") {
      const alias = node.object.name;
      if (!this.resolveLocal(alias)) {
        if (moduleInfo.vars.has(alias)) {
          // A top-level value is not a module. Use the normal path.
        } else if (moduleInfo.imports.has(alias)) {
          const record = moduleInfo.imports.get(alias);
          if (record.kind === "builtin") {
            if (BROWSER_MODULES.has(record.name)) {
              this.unsupported(
                module,
                node.loc,
                "E201",
                `The module '${record.name}' needs a browser or Node.js, so a native build cannot use it.`,
                "Run this program with plain boss run file.boss instead, or build a page or game with boss build file.boss --html.",
              );
            }
            if (record.name === "math" && node.name === "pi") {
              return "b_num(3.14159265358979323846)";
            }
            const fnInfo = STDLIB_MODULES[record.name] && STDLIB_MODULES[record.name][node.name];
            if (fnInfo) {
              this.unsupported(
                module,
                node.loc,
                "E202",
                `The module function '${record.name}.${node.name}' cannot be used as a value in a native build yet.`,
                "Run this program with plain boss run file.boss instead.",
              );
            }
            this.notSupported(module, node.loc);
          }
          const target = this.infos[record.module.index];
          const exported = target.funcs.get(node.name);
          if (exported) return this.funcRef(exported);
          if (target.vars.has(node.name)) return moduleVarName(target.index, node.name);
          this.notSupported(module, node.loc);
        } else if (alias === "env") {
          // Fall through to a normal map lookup on the env map.
        } else if (moduleInfo.funcs.has(alias) || GLOBAL_FUNCTIONS[alias]) {
          this.notSupported(module, node.loc);
        }
      }
    }
    return `b_prop(${this.expr(node.object)}, ${cString(node.name)}, ${this.locExpr(module.index, node.loc)})`;
  }

  compileVariable(node) {
    const moduleInfo = this.ctx.moduleInfo;
    const module = moduleInfo.module;
    const name = node.name;
    if (this.resolveLocal(name)) return cVar(name);
    if (moduleInfo.vars.has(name)) return moduleVarName(moduleInfo.index, name);
    if (moduleInfo.funcs.has(name)) return this.funcRef(moduleInfo.funcs.get(name));
    if (moduleInfo.imports.has(name)) {
      this.unsupported(
        module,
        node.loc,
        "E200",
        "A module cannot be used as a value in a native build yet.",
        "Run this program with plain boss run file.boss instead.",
      );
    }
    if (name === "env") return "b_env_global";
    if (GLOBAL_FUNCTIONS[name]) {
      this.unsupported(
        module,
        node.loc,
        "E202",
        `The built-in function '${name}' cannot be used as a value in a native build yet.`,
        "Run this program with plain boss run file.boss instead.",
      );
    }
    this.notSupported(module, node.loc);
    return "b_null()";
  }

  compileUserCall(fn, node, loc) {
    const module = this.ctx.moduleInfo.module;
    const args = new Array(fn.params.length).fill("b_undef()");
    for (let i = 0; i < node.positional.length; i += 1) {
      args[i] = this.expr(node.positional[i]);
    }
    for (const arg of node.named) {
      const index = fn.params.findIndex((p) => p.name === arg.name);
      if (index < 0) this.notSupported(module, arg.loc);
      args[index] = this.expr(arg.value);
    }
    return `${fn.cname}(${fn.params.length}, ${arrayExpr(args, "BValue")}, ${loc})`;
  }

  resolveCallArgs(params, node, module, loc) {
    const args = new Array(params.length).fill("b_undef()");
    for (let i = 0; i < node.positional.length; i += 1) {
      if (i >= params.length) this.notSupported(module, node.positional[i].loc || loc);
      args[i] = this.expr(node.positional[i]);
    }
    for (const arg of node.named) {
      const index = params.indexOf(arg.name);
      if (index < 0) this.notSupported(module, arg.loc);
      args[index] = this.expr(arg.value);
    }
    return args;
  }

  compileModuleCall(modName, fnName, info, node, loc) {
    const module = this.ctx.moduleInfo.module;
    const args = this.resolveCallArgs(info.params, node, module, loc);
    return `b_${modName}_${fnName}(${[...args, loc].join(", ")})`;
  }

  compileGlobalCall(name, node, loc) {
    const module = this.ctx.moduleInfo.module;
    const info = GLOBAL_FUNCTIONS[name];
    if (name === "print") {
      if (node.named.length > 0) this.notSupported(module, node.named[0].loc);
      const args = node.positional.map((arg) => this.expr(arg));
      return `b_global_print(${args.length}, ${arrayExpr(args, "BValue")}, ${loc})`;
    }
    const args = this.resolveCallArgs(info.params, node, module, loc);
    return `b_global_${name}(${info.params.length}, ${arrayExpr(args, "BValue")}, ${loc})`;
  }

  compileIndirectCall(calleeExpr, node, loc) {
    const module = this.ctx.moduleInfo.module;
    if (node.named.length > 0) {
      this.unsupported(
        module,
        node.named[0].loc,
        "E202",
        "Named arguments are not supported for a function value in a native build yet.",
        "Run this program with plain boss run file.boss instead, or pass the values by position.",
      );
    }
    const args = node.positional.map((arg) => this.expr(arg));
    return `b_call_fn(${calleeExpr}, ${args.length}, ${arrayExpr(args, "BValue")}, ${loc})`;
  }

  compileCall(node) {
    const moduleInfo = this.ctx.moduleInfo;
    const module = moduleInfo.module;
    const loc = this.locExpr(module.index, node.loc);
    const callee = node.callee;
    if (callee.type === "Variable") {
      const name = callee.name;
      if (this.resolveLocal(name)) {
        return this.compileIndirectCall(cVar(name), node, loc);
      }
      if (moduleInfo.vars.has(name)) {
        return this.compileIndirectCall(moduleVarName(moduleInfo.index, name), node, loc);
      }
      if (moduleInfo.funcs.has(name)) {
        return this.compileUserCall(moduleInfo.funcs.get(name), node, loc);
      }
      if (moduleInfo.imports.has(name)) {
        this.notSupported(module, callee.loc);
      }
      if (GLOBAL_FUNCTIONS[name]) {
        return this.compileGlobalCall(name, node, loc);
      }
      this.notSupported(module, callee.loc);
    }
    if (callee.type === "Property") {
      if (callee.object.type === "Variable") {
        const alias = callee.object.name;
        if (!this.resolveLocal(alias) && moduleInfo.imports.has(alias)) {
          const record = moduleInfo.imports.get(alias);
          if (record.kind === "builtin") {
            if (BROWSER_MODULES.has(record.name)) {
              this.unsupported(
                module,
                callee.loc,
                "E201",
                `The module '${record.name}' needs a browser or Node.js, so a native build cannot use it.`,
                "Run this program with plain boss run file.boss instead, or build a page or game with boss build file.boss --html.",
              );
            }
            const fnInfo = STDLIB_MODULES[record.name] && STDLIB_MODULES[record.name][callee.name];
            if (!fnInfo) this.notSupported(module, callee.loc);
            return this.compileModuleCall(record.name, callee.name, fnInfo, node, loc);
          }
          const target = this.infos[record.module.index];
          const fn = target.funcs.get(callee.name);
          if (fn) return this.compileUserCall(fn, node, loc);
          if (target.vars.has(callee.name)) {
            return this.compileIndirectCall(moduleVarName(target.index, callee.name), node, loc);
          }
          this.notSupported(module, callee.loc);
        }
      }
      const calleeExpr = this.expr(callee);
      return this.compileIndirectCall(calleeExpr, node, loc);
    }
    if (callee.type === "FunctionExpr") {
      this.functionUnsupported(module, callee.loc);
    }
    const calleeExpr = this.expr(callee);
    return this.compileIndirectCall(calleeExpr, node, loc);
  }

  expr(node) {
    const moduleInfo = this.ctx.moduleInfo;
    const module = moduleInfo.module;
    const loc = this.locExpr(module.index, node.loc);
    switch (node.type) {
      case "NumberLiteral":
        return `b_num(${numLiteral(node.value)})`;
      case "TextLiteral":
        return `b_str(${cString(node.value)})`;
      case "BooleanLiteral":
        return node.value ? "b_bool(1)" : "b_bool(0)";
      case "NullLiteral":
        return "b_null()";
      case "Template": {
        const parts = [];
        for (const part of node.parts) {
          if (part.text !== undefined) {
            parts.push(`b_str(${cString(part.text)})`);
          } else {
            const ploc = this.locExpr(module.index, part.expr.loc || node.loc);
            parts.push(`b_to_text(${this.expr(part.expr)}, ${ploc})`);
          }
        }
        if (parts.length === 0) return 'b_str("")';
        if (parts.length === 1) return parts[0];
        return `b_concat_texts(${parts.length}, ${arrayExpr(parts, "BValue")})`;
      }
      case "Variable":
        return this.compileVariable(node);
      case "ListLiteral": {
        const items = node.items.map((item) => this.expr(item));
        return `b_list_lit(${items.length}, ${arrayExpr(items, "BValue")})`;
      }
      case "MapLiteral": {
        const keys = node.entries.map((entry) => cString(entry.key));
        const vals = node.entries.map((entry) => this.expr(entry.value));
        return `b_map_make(${node.entries.length}, ${arrayExpr(keys, "const char*")}, ${arrayExpr(vals, "BValue")}, ${loc})`;
      }
      case "FunctionExpr":
        this.functionUnsupported(module, node.loc);
        return "b_null()";
      case "Property":
        return this.compileProperty(node);
      case "Index":
        return `b_index(${this.expr(node.object)}, ${this.expr(node.index)}, ${loc})`;
      case "Call":
        return this.compileCall(node);
      case "Unary": {
        const operand = this.expr(node.operand);
        if (node.op === "-") return `b_neg(${operand}, ${loc})`;
        return `b_not(${operand}, ${loc})`;
      }
      case "Logical": {
        const left = this.expr(node.left);
        const right = this.expr(node.right);
        if (node.op === "and") {
          return `(b_need_bool(${left}, ${loc}).as.b ? b_need_bool(${right}, ${loc}) : b_bool(0))`;
        }
        return `(b_need_bool(${left}, ${loc}).as.b ? b_bool(1) : b_need_bool(${right}, ${loc}))`;
      }
      case "Binary": {
        const left = this.expr(node.left);
        const right = this.expr(node.right);
        if (node.op === "==") return `b_eq(${left}, ${right})`;
        if (node.op === "!=") return `b_ne(${left}, ${right})`;
        const fn = BINARY_FUNCS[node.op];
        if (!fn) {
          this.notSupported(module, node.loc);
        }
        return `${fn}(${left}, ${right}, ${loc})`;
      }
      default:
        this.notSupported(module, node.loc);
        return "b_null()";
    }
  }

  emit(stmts, indent, topLevel) {
    const lines = [];
    for (const stmt of stmts) {
      lines.push(...this.emitStatement(stmt, indent, topLevel));
    }
    return lines;
  }

  emitStatement(stmt, indent, topLevel) {
    const moduleInfo = this.ctx.moduleInfo;
    const module = moduleInfo.module;
    if (stmt.type === "ImportStmt") return [];
    if (stmt.type === "ToolStmt") return [];
    if (stmt.type === "TestStmt") return [];
    const decl = stmt.type === "ExportStmt" ? stmt.declaration : stmt;
    if (decl.type === "FunctionDecl") {
      if (topLevel) return [];
      this.unsupported(
        module,
        decl.loc,
        "E202",
        "Native builds cannot make a function inside a block yet.",
        "Run this program with plain boss run file.boss instead, or move the function to the top of the file.",
      );
    }
    if (decl.type === "LetStmt") {
      return this.emitLet(decl, indent, topLevel);
    }
    return this.emitOther(stmt, indent);
  }

  emitLet(decl, indent, topLevel) {
    const moduleInfo = this.ctx.moduleInfo;
    const p = pad(indent);
    let value = this.expr(decl.value);
    const loc = this.locExpr(moduleInfo.index, decl.loc);
    if (decl.typeHint && decl.typeHint !== "any") {
      const what = `The name '${decl.name}' has the type hint ${decl.typeHint}, but this value is`;
      value = `b_check_hint(${value}, ${cString(decl.typeHint)}, ${loc}, ${cString(what)}, "Change the value, or change the type hint.")`;
    }
    if (topLevel) {
      return [`${p}${moduleVarName(moduleInfo.index, decl.name)} = ${value};`];
    }
    this.declareLocal(decl.name);
    return [`${p}BValue ${cVar(decl.name)} = ${value};`];
  }

  emitOther(stmt, indent) {
    const moduleInfo = this.ctx.moduleInfo;
    const module = moduleInfo.module;
    const p = pad(indent);
    const loc = (node) => this.locExpr(moduleInfo.index, node.loc);
    switch (stmt.type) {
      case "AssignStmt": {
        const target = stmt.target;
        if (target.type === "Variable") {
          let value = this.expr(stmt.value);
          if (target.bindingType && target.bindingType !== "any") {
            const what = `'${target.name}' has the type hint ${target.bindingType}, but this value is`;
            value = `b_check_hint(${value}, ${cString(target.bindingType)}, ${loc(stmt)}, ${cString(what)}, "Assign the right value, or remove the type hint.")`;
          }
          if (this.resolveLocal(target.name)) {
            return [`${p}${cVar(target.name)} = ${value};`];
          }
          if (moduleInfo.vars.has(target.name)) {
            return [`${p}${moduleVarName(moduleInfo.index, target.name)} = ${value};`];
          }
          this.notSupported(module, target.loc);
        }
        if (target.type === "Property") {
          const object = this.expr(target.object);
          const value = this.expr(stmt.value);
          return [`${p}b_set_prop(${object}, ${cString(target.name)}, ${value}, ${loc(target)});`];
        }
        if (target.type === "Index") {
          const object = this.expr(target.object);
          const index = this.expr(target.index);
          const value = this.expr(stmt.value);
          return [`${p}b_set_index(${object}, ${index}, ${value}, ${loc(target)});`];
        }
        this.notSupported(module, stmt.loc);
        return [];
      }
      case "ExprStmt":
        return [`${p}(void)(${this.expr(stmt.expr)});`];
      case "IfStmt": {
        const lines = [];
        const condition = this.expr(stmt.condition);
        lines.push(`${p}if (b_need_bool(${condition}, ${loc(stmt.condition)}).as.b) {`);
        lines.push(...this.withScope(() => this.emit(stmt.thenBody, indent + 2, false)));
        if (stmt.elseBody) {
          lines.push(`${p}} else {`);
          lines.push(...this.withScope(() => this.emit(stmt.elseBody, indent + 2, false)));
        }
        lines.push(`${p}}`);
        return lines;
      }
      case "WhileStmt": {
        const lines = [];
        const condition = this.expr(stmt.condition);
        lines.push(`${p}while (b_need_bool(${condition}, ${loc(stmt.condition)}).as.b) {`);
        this.loops.push({ handlers: this.handlers });
        try {
          lines.push(...this.withScope(() => this.emit(stmt.body, indent + 2, false)));
        } finally {
          this.loops.pop();
        }
        lines.push(`${p}}`);
        return lines;
      }
      case "ForStmt": {
        const it = this.nextTemp("__it");
        const lines = [];
        lines.push(`${p}{`);
        lines.push(`${p}  BValue ${cVar(stmt.name)};`);
        if (stmt.rangeEnd) {
          const start = this.expr(stmt.iterable);
          const end = this.expr(stmt.rangeEnd);
          lines.push(`${p}  BIter ${it} = b_iter_range(${start}, ${end}, ${loc(stmt)});`);
        } else {
          const iterable = this.expr(stmt.iterable);
          lines.push(`${p}  BIter ${it} = b_iter_new(${iterable}, ${loc(stmt.iterable)});`);
        }
        lines.push(`${p}  while (b_iter_next(&${it}, &${cVar(stmt.name)})) {`);
        this.loops.push({ handlers: this.handlers });
        try {
          lines.push(
            ...this.withScope(() => {
              this.declareLocal(stmt.name);
              return this.emit(stmt.body, indent + 4, false);
            }),
          );
        } finally {
          this.loops.pop();
        }
        lines.push(`${p}  }`);
        lines.push(`${p}}`);
        return lines;
      }
      case "ReturnStmt": {
        let value = stmt.value ? this.expr(stmt.value) : "b_null()";
        const temp = this.nextTemp("__ret");
        const lines = [];
        lines.push(`${p}{`);
        lines.push(`${p}  BValue ${temp} = ${value};`);
        if (this.returnHint && this.returnHint !== "any") {
          lines.push(
            `${p}  b_check_return(${temp}, ${cString(this.returnHint)}, ${cString(this.fnName || "this function")}, ${loc(stmt)});`,
          );
        }
        if (this.handlers > 0) {
          lines.push(`${p}  b_try_pop_n(${this.handlers});`);
        }
        lines.push(`${p}  return ${temp};`);
        lines.push(`${p}}`);
        return lines;
      }
      case "BreakStmt":
      case "ContinueStmt": {
        const loop = this.loops[this.loops.length - 1];
        const pops = loop ? this.handlers - loop.handlers : 0;
        const lines = [];
        if (pops > 0) lines.push(`${p}b_try_pop_n(${pops});`);
        lines.push(`${p}${stmt.type === "BreakStmt" ? "break" : "continue"};`);
        return lines;
      }
      case "TryStmt": {
        const hid = this.nextTemp("__h");
        const lines = [];
        lines.push(`${p}{`);
        lines.push(`${p}  BHandler ${hid};`);
        lines.push(`${p}  if (B_TRY_PUSH(${hid}) == 0) {`);
        this.handlers += 1;
        try {
          lines.push(...this.withScope(() => this.emit(stmt.tryBody, indent + 4, false)));
        } finally {
          this.handlers -= 1;
        }
        lines.push(`${p}    b_try_pop();`);
        lines.push(`${p}  } else {`);
        lines.push(
          ...this.withScope(() => {
            this.declareLocal(stmt.catchName);
            const inner = [];
            inner.push(
              `${pad(indent + 4)}BValue ${cVar(stmt.catchName)} = b_caught(${this.locExpr(moduleInfo.index, stmt.catchLoc)});`,
            );
            inner.push(...this.emit(stmt.catchBody, indent + 4, false));
            return inner;
          }),
        );
        lines.push(`${p}  }`);
        lines.push(`${p}}`);
        return lines;
      }
      case "ThrowStmt":
        return [`${p}b_throw_value(${this.expr(stmt.value)}, ${loc(stmt)});`];
      default:
        this.notSupported(module, stmt.loc);
        return [];
    }
  }

  compileFunction(info) {
    const moduleInfo = info.moduleInfo;
    const module = moduleInfo.module;
    const decl = info.decl;
    const saved = {
      ctx: this.ctx,
      handlers: this.handlers,
      loops: this.loops,
      fnName: this.fnName,
      returnHint: this.returnHint,
      scopes: this.scopes,
    };
    this.ctx = { moduleInfo };
    this.handlers = 0;
    this.loops = [];
    this.fnName = decl.name;
    this.returnHint = decl.returnType || null;
    this.scopes = [new Set()];
    const lines = [];
    const loc = this.locExpr(module.index, decl.loc);
    try {
      lines.push(`static BValue ${info.cname}(int argc, BValue *argv, BLoc loc) {`);
      lines.push(
        `  if (argc > ${decl.params.length}) b_fail_extra_args(${cString(decl.name)}, ${decl.params.length}, argc, loc);`,
      );
      for (let i = 0; i < decl.params.length; i += 1) {
        const param = decl.params[i];
        this.declareLocal(param.name);
        lines.push(`  BValue ${cVar(param.name)} = (argc > ${i}) ? argv[${i}] : b_undef();`);
      }
      for (const param of decl.params) {
        if (param.defaultExpr) {
          const value = this.expr(param.defaultExpr);
          lines.push(`  if (${cVar(param.name)}.tag == T_UNDEF) ${cVar(param.name)} = ${value};`);
        }
      }
      for (const param of decl.params) {
        if (!param.defaultExpr) {
          lines.push(
            `  b_need_arg(${cVar(param.name)}, ${cString(decl.name)}, ${cString(param.name)}, ${loc});`,
          );
        }
      }
      for (const param of decl.params) {
        if (param.typeHint && param.typeHint !== "any") {
          lines.push(
            `  b_check_param(${cVar(param.name)}, ${cString(param.typeHint)}, ${cString(param.name)}, ${cString(decl.name)}, ${loc});`,
          );
        }
      }
      lines.push(...this.emit(decl.body, 2, false));
      if (decl.returnType && decl.returnType !== "any") {
        const endLoc = this.locExpr(module.index, decl.endLoc || decl.loc);
        lines.push("  {");
        lines.push("    BValue __ret = b_null();");
        lines.push(
          `    b_check_return(__ret, ${cString(decl.returnType)}, ${cString(decl.name)}, ${endLoc});`,
        );
        lines.push("    return __ret;");
        lines.push("  }");
      } else {
        lines.push("  return b_null();");
      }
      lines.push("}");
    } finally {
      this.ctx = saved.ctx;
      this.handlers = saved.handlers;
      this.loops = saved.loops;
      this.fnName = saved.fnName;
      this.returnHint = saved.returnHint;
      this.scopes = saved.scopes;
    }
    return lines;
  }

  compileModuleInit(info) {
    const moduleInfo = info;
    const module = moduleInfo.module;
    const saved = {
      ctx: this.ctx,
      handlers: this.handlers,
      loops: this.loops,
      fnName: this.fnName,
      returnHint: this.returnHint,
      scopes: this.scopes,
    };
    this.ctx = { moduleInfo };
    this.handlers = 0;
    this.loops = [];
    this.fnName = null;
    this.returnHint = null;
    this.scopes = [];
    const lines = [`static void init_m${module.index}(void) {`];
    try {
      lines.push(...this.emit(module.program.body, 2, true));
    } finally {
      this.ctx = saved.ctx;
      this.handlers = saved.handlers;
      this.loops = saved.loops;
      this.fnName = saved.fnName;
      this.returnHint = saved.returnHint;
      this.scopes = saved.scopes;
    }
    lines.push("}");
    return lines;
  }

  validateImports() {
    for (const info of this.infos) {
      const module = info.module;
      for (const stmt of module.program.body) {
        if (stmt.type !== "ImportStmt") continue;
        const record = module.imports.get(stmt.alias);
        if (record && record.kind === "builtin" && BROWSER_MODULES.has(record.name)) {
          const hint =
            record.name === "web"
              ? "Run this program with plain boss run file.boss instead."
              : "Run this program with plain boss run file.boss instead, or build a page or game with boss build file.boss --html.";
          this.unsupported(
            module,
            stmt.pathLoc,
            "E201",
            `The module '${record.name}' needs a browser or Node.js, so a native build cannot use it.`,
            hint,
          );
        }
      }
    }
  }

  generate() {
    this.buildInfos();
    this.validateImports();

    const sourceLines = [];
    for (const module of this.modules) {
      const lines = module.source.split(/\r?\n/).map((line) => cString(line));
      sourceLines.push(`static const char *b_src_${module.index}[] = {${lines.join(", ")}};`);
    }

    for (const info of this.infos) {
      for (const name of info.vars) {
        this.globalDecls.push(`static BValue ${moduleVarName(info.index, name)};`);
      }
      for (const fn of info.funcs.values()) {
        this.prototypes.push(
          `static BValue ${fn.cname}(int argc, BValue *argv, BLoc loc);`,
        );
      }
    }

    for (const info of this.infos) {
      for (const fn of info.funcs.values()) {
        this.functionDefs.push(...this.compileFunction(fn), "");
      }
      this.initDefs.push(...this.compileModuleInit(info), "");
    }

    const out = [];
    out.push(`/* Generated by Boss from ${this.modules[this.modules.length - 1].display}. Edit the .boss file, not this file. */`);
    out.push('#include "boss_runtime.h"');
    out.push("");
    out.push(...sourceLines);
    out.push("");
    out.push(...this.globalDecls);
    if (this.globalDecls.length > 0) out.push("");
    out.push(...this.prototypes);
    if (this.prototypes.length > 0) out.push("");
    out.push(...this.functionDefs);
    out.push(...this.initDefs);
    out.push("int main(void) {");
    out.push("  BHandler __main_handler;");
    for (const module of this.modules) {
      const lineCount = module.source.split(/\r?\n/).length;
      out.push(
        `  b_add_source(${module.index}, ${cString(module.display)}, ${lineCount}, b_src_${module.index});`,
      );
    }
    out.push("  if (B_TRY_PUSH(__main_handler) == 0) {");
    out.push("    b_init();");
    for (const module of this.modules) {
      out.push(`    init_m${module.index}();`);
    }
    out.push("    b_try_pop();");
    out.push("    b_shutdown();");
    out.push("    return 0;");
    out.push("  }");
    out.push("  b_report_error();");
    out.push("  b_shutdown();");
    out.push("  return 1;");
    out.push("}");
    out.push("");
    return `${out.join("\n")}`;
  }
}

export function compileNativeFile(entryPath) {
  const modules = loadProgram(entryPath);
  for (const module of modules) {
    checkProgram(module.program, {
      file: module.display,
      source: module.source,
      imports: module.imports,
    });
  }
  const compiler = new NativeCompiler(modules);
  const code = compiler.generate();
  return {
    code,
    entry: modules[modules.length - 1],
    modules: modules.map((module) => ({
      index: module.index,
      name: module.display,
      path: module.absPath,
      source: module.source,
    })),
  };
}
