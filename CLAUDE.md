# node-dbc-reader

WoW 3.3.5a WDBC file reader. Reads any `.dbc` file and returns structured data.

## Quick usage (programmatic)

```ts
const { readDbc } = require("./dist");

// Auto-detects schema by filename (looks in src/schemas/azerothcore/)
const spells = readDbc("path/to/Spell.dbc");

// No schema needed — works with any DBC, fields named field_0, field_1, ...
const rows = readDbc("path/to/AnyFile.dbc", { raw: true });

// If no matching schema exists, automatically falls back to raw mode
const custom = readDbc("path/to/Unknown.dbc");
```

## Quick usage (CLI)

```bash
# Read a DBC file (auto-schema or raw fallback)
node dist/cli.js path/to/Spell.dbc

# Search
node dist/cli.js path/to/Spell.dbc --search "Fireball"

# Export to SQL
node dist/cli.js path/to/Spell.dbc --search "Fireball" -t sql -f output.sql

# Read all DBCs in a directory
node dist/cli.js --path ./my-dbcs/ --header

# Force raw mode (no schema)
node dist/cli.js path/to/File.dbc --raw
```

## Build

```bash
npm install && npm run build
```

## Schemas

JSON schema files in `src/schemas/azerothcore/` map field names and types to DBC columns.
109 schemas available (Spell, AreaTable, Map, Item, Talent, etc.).
Schema is optional — without one, fields are auto-detected as 4-byte values with string auto-resolution.

## Architecture

- `src/dbc.ts` — `DbcReader` class + `readDbc()` convenience function
- `src/cli.ts` — CLI entry point (commander)
- `src/schema.ts` — Schema wrapper
- `src/types.ts` — TypeScript types
- `src/schemas/azerothcore/*.json` — 109 DBC schema definitions

## DBC format (WDBC)

- Header: 20 bytes (magic "WDBC" + recordCount + fieldCount + recordSize + stringBlockSize)
- All fields are 4 bytes (uint32/int32/float/string offset)
- Strings are stored in a null-terminated UTF-8 string block at the end of the file
- String fields contain an offset into the string block
