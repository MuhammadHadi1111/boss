import { read } from "./reader.js";
import { Parser } from "./parser.js";

// Simple warnings that help a beginner find small mistakes.
export function lintSource(source, file = "<program>") {
  const tokens = read(source, file);
  const program = new Parser(tokens, { file, source }).parseProgram();
  const warnings = [];
  const allBindings = [];
  let scope = { parent: null, bindings: new Map() };

  const lookup = (name) => {
    let current = scope;
    while (current) {
      if (current.bindings.has(name)) return current.bindings.get(name);
      current = current.parent;
    }
    return null;
  };

  const outerLookup = (name) => {
    let current = scope.parent;
    while (current) {
      if (current.bindings.has(name)) return current.bindings.get(name);
      current = current.parent;
    }
    return null;
  };

  const declare = (name, loc, kind, extra = {}) => {
    if ((kind === "let" || kind === "const") && outerLookup(name)) {
      warnings.push({
        code: "W002",
        line: loc.line,
        column: loc.column,
        message: `The name '${name}' hides another name with the same name. Choose another name.`,
      });
    }
    const binding = { name, loc, kind, uses: 0, exported: false, ...extra };
    scope.bindings.set(name, binding);
    allBindings.push(binding);
    return binding;
  };

  const use = (name) => {
    const binding = lookup(name);
    if (binding) binding.uses += 1;
  };

  const withScope = (fn) => {
    const prev = scope;
    scope = { parent: prev, bindings: new Map() };
    try {
      return fn();
    } finally {
      scope = prev;
    }
  };

  const warnEmpty = (loc, what) => {
    warnings.push({
      code: "W003",
      line: loc.line,
      column: loc.column,
      message: `This ${what} block is empty. Add the code you want inside it, or remove the block.`,
    });
  };

  const refs = (node) => {
    if (!node) return;
    switch (node.type) {
      case "Variable":
        use(node.name);
        return;
      case "Template":
        for (const part of node.parts) if (part.expr) refs(part.expr);
        return;
      case "ListLiteral":
        for (const item of node.items) refs(item);
        return;
      case "MapLiteral":
        for (const entry of node.entries) refs(entry.value);
        return;
      case "FunctionExpr":
        withScope(() => {
          for (const param of node.params) declare(param.name, param.loc, "param");
          if (node.body.length === 0) warnEmpty(node.loc, "function");
          for (const item of node.body) stmt(item);
        });
        return;
      case "Property":
        refs(node.object);
        return;
      case "Index":
        refs(node.object);
        refs(node.index);
        return;
      case "Call":
        refs(node.callee);
        for (const arg of node.positional) refs(arg);
        for (const arg of node.named) refs(arg.value);
        return;
      case "Unary":
        refs(node.operand);
        return;
      case "Logical":
      case "Binary":
        refs(node.left);
        refs(node.right);
        return;
      default:
        return;
    }
  };

  const stmt = (node) => {
    switch (node.type) {
      case "FunctionDecl":
        declare(node.name, node.nameLoc, "function", { exported: node.exported === true });
        withScope(() => {
          for (const param of node.params) declare(param.name, param.loc, "param");
          if (node.body.length === 0) warnEmpty(node.loc, "function");
          for (const item of node.body) stmt(item);
        });
        return;
      case "LetStmt":
        declare(node.name, node.nameLoc, node.isConst ? "const" : "let", { exported: node.exported === true });
        refs(node.value);
        return;
      case "AssignStmt":
        if (node.target.type === "Variable") use(node.target.name);
        else {
          refs(node.target.object);
          if (node.target.type === "Index") refs(node.target.index);
        }
        refs(node.value);
        return;
      case "ExprStmt":
        refs(node.expr);
        return;
      case "IfStmt":
        refs(node.condition);
        if (node.thenBody.length === 0) warnEmpty(node.loc, "if");
        withScope(() => {
          for (const item of node.thenBody) stmt(item);
        });
        if (node.elseBody) {
          withScope(() => {
            for (const item of node.elseBody) stmt(item);
          });
        }
        return;
      case "WhileStmt":
        refs(node.condition);
        if (node.body.length === 0) warnEmpty(node.loc, "while");
        withScope(() => {
          for (const item of node.body) stmt(item);
        });
        return;
      case "ForStmt":
        refs(node.iterable);
        refs(node.rangeEnd);
        if (node.body.length === 0) warnEmpty(node.loc, "for");
        withScope(() => {
          declare(node.name, node.nameLoc, "loop");
          for (const item of node.body) stmt(item);
        });
        return;
      case "ReturnStmt":
        refs(node.value);
        return;
      case "TryStmt":
        withScope(() => {
          for (const item of node.tryBody) stmt(item);
        });
        withScope(() => {
          declare(node.catchName, node.catchLoc, "catch");
          if (node.catchBody.length === 0) {
            warnings.push({
              code: "W004",
              line: node.catchLoc.line,
              column: node.catchLoc.column,
              message: "This catch block does nothing. Use the error, or print problem.message, or remove the try.",
            });
          }
          for (const item of node.catchBody) stmt(item);
        });
        return;
      case "ThrowStmt":
        refs(node.value);
        return;
      case "ToolStmt":
        if (node.body.length === 0) warnEmpty(node.loc, "tool");
        withScope(() => {
          for (const input of node.inputs) declare(input.name, input.loc, "input");
          for (const item of node.body) stmt(item);
        });
        return;
      case "TestStmt":
        if (node.body.length === 0) warnEmpty(node.loc, "test");
        withScope(() => {
          for (const item of node.body) stmt(item);
        });
        return;
      case "ImportStmt":
        declare(node.alias, node.aliasLoc, "import");
        return;
      case "ExportStmt":
        node.declaration.exported = true;
        stmt(node.declaration);
        return;
      default:
        return;
    }
  };

  for (const item of program.body) stmt(item);

  for (const binding of allBindings) {
    if (binding.exported) continue;
    if (binding.name.startsWith("_")) continue;
    if (binding.uses === 0) {
      warnings.push({
        code: "W001",
        line: binding.loc.line,
        column: binding.loc.column,
        message: `The name '${binding.name}' is never used. Remove it, or use it.`,
      });
    }
  }

  warnings.sort((a, b) => a.line - b.line || a.column - b.column || a.code.localeCompare(b.code));
  const seen = new Set();
  return warnings.filter((item) => {
    const key = `${item.code}:${item.line}:${item.column}:${item.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
