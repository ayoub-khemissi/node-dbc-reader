# node-dbc-reader

WoW 3.3.5a DBC (WDBC) file reader and exporter for Node.js.

Reads any `.dbc` file with or without a schema. Exports to JSON or SQL.

## Install

```bash
npm install
npm run build
```

## CLI

```bash
# Read a DBC file directly
node dist/cli.js Spell.dbc
node dist/cli.js path/to/LFGDungeons.dbc

# Search across fields
node dist/cli.js Spell.dbc --search "Fireball"
node dist/cli.js Spell.dbc --search "Fireball" --columns Name_Lang_enUS

# Export to SQL
node dist/cli.js Spell.dbc -t sql -f output.sql

# Scan a whole directory
node dist/cli.js --path ./dbcs/ --header
node dist/cli.js --path ./dbcs/ --search "Ragnaros"

# Force raw mode (skip schema, auto-detect fields)
node dist/cli.js Spell.dbc --raw
```

### Options

| Option | Description |
|---|---|
| `-p, --path <dir>` | Directory containing `.dbc` files |
| `-s, --search <text>` | Search text (regex supported) |
| `-c, --columns <cols...>` | Limit search to specific columns |
| `-t, --out-type <type>` | Output format: `json` (default), `sql` |
| `-f, --file <name>` | Write output to file |
| `--schema <folder>` | Schema folder (default: `azerothcore`) |
| `--schema-dir <dir>` | Custom schema directory path |
| `--raw` | Skip schema, read all fields as raw 4-byte values |
| `--header` | Show DBC header info only |

## API

```ts
import { readDbc, DbcReader } from "node-dbc-reader";

// One-liner — auto-detects schema by filename
const spells = readDbc("path/to/Spell.dbc");
console.log(spells[0].Name_Lang_enUS);

// Raw mode — works with any DBC, no schema needed
const rows = readDbc("path/to/Unknown.dbc", { raw: true });
console.log(rows[0].field_0);

// Full control
const reader = new DbcReader("path/to/Spell.dbc", "azerothcore/spell");
const data = reader.read();
const header = reader.getHeader();
console.log(`${header.recordCount} records, ${header.fieldCount} fields`);
```

If no schema is found for a DBC, the reader falls back to raw mode automatically (no crash).

## Schemas

109 schema files in `src/schemas/azerothcore/` define field names and types for WoW 3.3.5a DBCs.

Schema format (`src/schemas/azerothcore/spell.json`):
```json
[
  { "name": "ID", "type": "int" },
  { "name": "Category", "type": "uint" },
  { "name": "Name_Lang_enUS", "type": "string" }
]
```

Field types: `int`, `uint`, `float`, `string`, `byte`

To generate schemas from a database, see `apps/schema-generator/`.

## License

AGPL-3.0-or-later
