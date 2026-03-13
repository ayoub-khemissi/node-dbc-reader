import * as fs from "fs";
import * as path from "path";
import { Command } from "commander";
import { DbcReader } from "./dbc";
import type { DbcRow, OutputFormat } from "./types";

function escapeSQL(str: string): string {
  return str.replace(/[\0\x08\x09\x1a\n\r"'\\\%]/g, (char) => {
    switch (char) {
      case "\0": return "\\0";
      case "\x08": return "\\b";
      case "\x09": return "\\t";
      case "\x1a": return "\\z";
      case "\n": return "\\n";
      case "\r": return "\\r";
      case "\"":
      case "'":
      case "\\":
      case "%":
        return "\\" + char;
      default:
        return char;
    }
  });
}

function toSQL(tableName: string, row: DbcRow): string {
  const table = `${tableName}_dbc`.toLowerCase();
  const values = Object.values(row).map((v) =>
    typeof v === "string" ? `'${escapeSQL(v)}'` : v
  );
  const keys = Object.keys(row).map((k) => "`" + k + "`");
  return `INSERT IGNORE INTO ${table} (${keys})\n VALUES (${values});`;
}

function searchInRow(
  row: DbcRow,
  search: string | undefined,
  columns: string[] | undefined
): DbcRow | null {
  if (!search) return row;

  const subset = columns
    ? Object.fromEntries(Object.entries(row).filter(([k]) => columns.includes(k)))
    : row;

  for (const val of Object.values(subset)) {
    if (`${val}`.search(search) >= 0) return row;
  }

  return null;
}

function resolveDbcFiles(inputs: string[], dbcDir?: string): { name: string; path: string }[] {
  const files: { name: string; path: string }[] = [];

  for (const input of inputs) {
    if (fs.existsSync(input) && input.endsWith(".dbc")) {
      files.push({
        name: path.basename(input, ".dbc"),
        path: path.resolve(input),
      });
    } else if (dbcDir) {
      const filePath = path.join(dbcDir, `${input}.dbc`);
      if (fs.existsSync(filePath)) {
        files.push({ name: input, path: filePath });
      } else {
        const caseMatch = fs.readdirSync(dbcDir).find(
          (f) => f.toLowerCase() === `${input.toLowerCase()}.dbc`
        );
        if (caseMatch) {
          files.push({
            name: caseMatch.replace(".dbc", ""),
            path: path.join(dbcDir, caseMatch),
          });
        } else {
          console.error(`Not found: ${input}`);
        }
      }
    } else {
      console.error(`Not found: ${input}`);
    }
  }

  return files;
}

function extractDBC(
  file: { name: string; path: string },
  opts: {
    search?: string;
    columns?: string[];
    outType: OutputFormat;
    file?: string;
    schema: string;
    schemaDir?: string;
    raw: boolean;
  }
): DbcRow[] {
  const reader = new DbcReader(
    file.path,
    opts.raw ? undefined : `${opts.schema}/${file.name.toLowerCase()}`,
    opts.schemaDir
  );

  const rows = reader.read();
  const header = reader.getHeader()!;
  const hasSchema = reader.getSchema() !== null;

  console.error(
    `${file.name}: ${header.recordCount} records, ${header.fieldCount} fields` +
    (hasSchema ? "" : " (no schema, raw mode)")
  );

  const found: DbcRow[] = [];
  for (const row of rows) {
    const match = searchInRow(row, opts.search, opts.columns);
    if (match) found.push(match);
  }

  return found;
}

function formatOutput(rows: DbcRow[], tableName: string, format: OutputFormat): string {
  switch (format) {
    case "sql":
      return rows.map((row) => toSQL(tableName, row)).join("\n");
    default:
      return JSON.stringify(rows, null, 2);
  }
}

const program = new Command();

program
  .name("dbc-reader")
  .description("Read and export WoW 3.3.5a DBC files")
  .arguments("[files...]")
  .option("-p, --path <dir>", "Directory containing .dbc files")
  .option("-s, --search <text>", "Search text (supports regex)")
  .option("-c, --columns <columns...>", "Columns to search in")
  .option("-t, --out-type <type>", "Output format: json, sql", "json")
  .option("-f, --file <filename>", "Write output to file")
  .option("--schema <folder>", "Schema folder name", "azerothcore")
  .option("--schema-dir <dir>", "Custom schema directory path")
  .option("--raw", "Read without schema (auto-detect fields)", false)
  .option("--header", "Show only DBC header info", false)
  .action((inputs: string[], opts: any) => {
    const dbcDir = opts.path;

    if (!inputs.length && dbcDir) {
      if (!fs.existsSync(dbcDir)) {
        console.error(`Directory not found: ${dbcDir}`);
        process.exit(1);
      }
      inputs = fs.readdirSync(dbcDir)
        .filter((f) => f.toLowerCase().endsWith(".dbc"))
        .map((f) => path.join(dbcDir, f));
    }

    if (!inputs.length) {
      console.error("No DBC files specified. Use: dbc-reader <file.dbc> or dbc-reader --path <dir>");
      process.exit(1);
    }

    const files = resolveDbcFiles(inputs, dbcDir);
    if (!files.length) {
      console.error("No valid DBC files found.");
      process.exit(1);
    }

    if (opts.header) {
      for (const file of files) {
        const reader = new DbcReader(file.path);
        reader.read();
        const h = reader.getHeader()!;
        console.log(`${file.name}:`);
        console.log(`  Records: ${h.recordCount}`);
        console.log(`  Fields:  ${h.fieldCount}`);
        console.log(`  Record size: ${h.recordSize} bytes`);
        console.log(`  String block: ${h.stringBlockSize} bytes`);
      }
      return;
    }

    let allResults: DbcRow[] = [];

    for (const file of files) {
      try {
        const rows = extractDBC(file, {
          search: opts.search,
          columns: opts.columns,
          outType: opts.outType as OutputFormat,
          file: opts.file,
          schema: opts.schema,
          schemaDir: opts.schemaDir,
          raw: opts.raw,
        });
        allResults = allResults.concat(rows);
      } catch (err: any) {
        console.error(`Error reading ${file.name}: ${err.message}`);
      }
    }

    const output = formatOutput(
      allResults,
      files.length === 1 ? files[0].name : "dbc",
      opts.outType as OutputFormat
    );

    if (opts.file) {
      fs.writeFileSync(opts.file, output);
      console.error(`Output written to ${opts.file}`);
    } else {
      console.log(output);
    }
  });

program.parse();
