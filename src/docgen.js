import fs from "node:fs";
import { BossError } from "./errors.js";
import { read } from "./reader.js";
import { Parser } from "./parser.js";
import {
  STDLIB_MODULES,
  STDLIB_CONSTANTS,
  GLOBAL_FUNCTIONS,
} from "./stdlib.js";

function signature(name, info) {
  const parts = info.params.map((param, index) => {
    const type = info.types[index] || "any";
    const optional = index >= info.required ? "?" : "";
    return `${param}${optional}: ${type}`;
  });
  return `${name}(${parts.join(", ")})`;
}

function cell(text) {
  return String(text).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

export function collectTools(file) {
  let source;
  try {
    source = fs.readFileSync(file, "utf8");
  } catch (_err) {
    throw new BossError(
      `I cannot read the file '${file}'.`,
      "Check that the file exists and the path is correct.",
      { file, line: 1, column: 1 },
      null,
      "E060",
    );
  }
  const tokens = read(source, file);
  const program = new Parser(tokens, { file, source }).parseProgram();
  return program.body
    .filter((stmt) => stmt.type === "ToolStmt")
    .map((stmt) => ({
      name: stmt.name,
      description: stmt.description,
      inputs: stmt.inputs.map((input) => ({
        name: input.name,
        type: input.typeHint || "any",
        description: input.description,
      })),
      returnType: stmt.returnType || "any",
    }));
}

export function docMarkdown(options = {}) {
  const toolGroups = options.toolGroups || [];
  const lines = [];
  lines.push("# Boss reference");
  lines.push("");
  lines.push("This page lists the built-in functions, the built-in modules, and the tools in your files.");
  lines.push("It is made with the `boss doc` command.");
  lines.push("");

  lines.push("## Global functions");
  lines.push("");
  lines.push("| Function | Returns | Notes |");
  lines.push("| --- | --- | --- |");
  const globalNotes = {
    print: "Show values on one line.",
    input: "Ask the user for one line of text.",
    len: "Count items in a list, map, or text.",
    number: "Turn text into a number.",
    error: "Make an error value for throw.",
    type_name: "Give the type name of a value.",
    is_null: "Say if a value is null.",
    check: "Fail a test when a condition is false.",
    check_equal: "Fail a test when two values are not equal.",
  };
  for (const [name, info] of Object.entries(GLOBAL_FUNCTIONS)) {
    lines.push(
      `| \`${cell(signature(name, info))}\` | ${info.returns} | ${cell(globalNotes[name] || "")} |`,
    );
  }
  lines.push("");

  lines.push("## Modules");
  lines.push("");
  for (const [moduleName, functions] of Object.entries(STDLIB_MODULES)) {
    lines.push(`### ${moduleName}`);
    lines.push("");
    lines.push('```boss');
    lines.push(`import "${moduleName}" as ${moduleName}`);
    lines.push("```");
    lines.push("");
    lines.push("| Function | Returns |");
    lines.push("| --- | --- |");
    for (const [name, info] of Object.entries(functions)) {
      lines.push(`| \`${cell(signature(`${moduleName}.${name}`, info))}\` | ${info.returns} |`);
    }
    const constants = STDLIB_CONSTANTS[moduleName] || {};
    if (Object.keys(constants).length > 0) {
      lines.push("");
      for (const [name, type] of Object.entries(constants)) {
        lines.push(`- \`${moduleName}.${name}\` is a ${type} value.`);
      }
    }
    lines.push("");
  }

  for (const group of toolGroups) {
    lines.push(`## Tools in ${group.file}`);
    lines.push("");
    if (group.tools.length === 0) {
      lines.push("This file has no tools.");
      lines.push("");
      continue;
    }
    for (const tool of group.tools) {
      lines.push(`### ${tool.name}`);
      lines.push("");
      lines.push(tool.description);
      lines.push("");
      if (tool.inputs.length > 0) {
        lines.push("| Input | Type | Description |");
        lines.push("| --- | --- | --- |");
        for (const input of tool.inputs) {
          lines.push(`| \`${input.name}\` | ${input.type} | ${cell(input.description)} |`);
        }
        lines.push("");
      } else {
        lines.push("This tool takes no inputs.");
        lines.push("");
      }
      lines.push(`Returns: ${tool.returnType}`);
      lines.push("");
    }
  }

  return `${lines.join("\n")}\n`;
}
