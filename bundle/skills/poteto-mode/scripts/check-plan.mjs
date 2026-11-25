#!/usr/bin/env node
import fs from "node:fs";
import process from "node:process";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node check-plan.mjs <plan.md>");
  process.exit(2);
}

let text;
try {
  text = fs.readFileSync(file, "utf8");
} catch (error) {
  console.error(`${file}: ${error.message}`);
  process.exit(2);
}
const lines = text.split(/\r?\n/);
const errors = [];
const sections = new Map();
const phases = [];
let section = null;
let phase = null;
let fence = null;
const openingFence = (line) => {
  const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  if (!match || (match[1][0] === "`" && match[2].includes("`"))) return null;
  return { char: match[1][0], length: match[1].length };
};
const closesFence = (line, opening) => {
  const match = /^ {0,3}(`+|~+)[ \t]*$/.exec(line);
  return match && match[1][0] === opening.char && match[1].length >= opening.length;
};
for (const [index, line] of lines.entries()) {
  if (fence) {
    if (closesFence(line, fence)) fence = null;
    continue;
  }
  fence = openingFence(line);
  if (fence) continue;
  const heading = /^## (.+)$/.exec(line);
  if (heading) {
    section = heading[1];
    phase = null;
    if (sections.has(section)) errors.push(`${file}:${index + 1}: duplicate section ${section}`);
    sections.set(section, []);
    continue;
  }
  if (section === "Phases" && /^### .+/.test(line)) {
    phase = { name: line.slice(4), line: index + 1, fields: new Map() };
    phases.push(phase);
    continue;
  }
  if (section) sections.get(section).push(line);
  if (phase) {
    const field = /^(Boundary|Dependencies|Files|Build|Visible result|Verify|Failure|Recovery|Rollback):\s*(.*)$/.exec(line);
    if (field) {
      if (phase.fields.has(field[1])) errors.push(`${file}:${index + 1}: duplicate phase field ${field[1]}`);
      phase.fields.set(field[1], field[2].trim());
    }
  }
}
if (!lines.some(line => /^# \S/.test(line))) errors.push(`${file}: missing plan title`);
for (const name of ["Goal", "Scope", "Phases", "Verification", "Risks"]) {
  if (!sections.has(name)) errors.push(`${file}: missing section ${name}`);
  else if (name !== "Phases" && !sections.get(name).some(line => line.trim())) {
    errors.push(`${file}: empty section ${name}`);
  }
}
if (!phases.length) errors.push(`${file}: no implementation phases`);
for (const entry of phases) {
  for (const field of ["Boundary", "Dependencies", "Files", "Build", "Visible result", "Verify"]) {
    if (!entry.fields.get(field)) errors.push(`${file}:${entry.line}: ${entry.name} lacks ${field}`);
  }
  const boundary = entry.fields.get("Boundary");
  if (boundary && !["local", "boundary-sensitive", "high-risk"].includes(boundary)) {
    errors.push(`${file}:${entry.line}: ${entry.name} has an unknown boundary`);
  }
  if (boundary === "high-risk") {
    for (const field of ["Failure", "Recovery", "Rollback"]) {
      if (!entry.fields.get(field)) errors.push(`${file}:${entry.line}: high-risk phase lacks ${field}`);
    }
  }
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`${file}: valid plan with ${phases.length} phases. Execution evidence remains required.`);
}
