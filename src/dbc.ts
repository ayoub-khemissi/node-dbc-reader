import * as fs from "fs";
import * as path from "path";
import { Schema } from "./schema";
import type { SchemaField, DbcHeader, DbcRow, ReadOptions } from "./types";

const MAGIC_NUMBER = 1128416343;
const HEADER_SIZE = 20;

export class DbcReader {
  private filePath: string;
  private schema: Schema | null = null;
  private header: DbcHeader | null = null;
  private rows: DbcRow[] = [];

  constructor(filePath: string, schema?: Schema | string, schemaDir?: string) {
    this.filePath = filePath;

    if (schema instanceof Schema) {
      this.schema = schema;
    } else if (typeof schema === "string") {
      this.schema = this.loadSchema(schema, schemaDir);
    }
  }

  private loadSchema(schemaName: string, schemaDir?: string): Schema | null {
    const dirs = schemaDir
      ? [schemaDir]
      : [
          path.join(__dirname, "..", "src", "schemas"),
          path.join(__dirname, "schemas"),
        ];

    for (const dir of dirs) {
      const schemaPath = path.join(dir, schemaName + ".json");
      if (fs.existsSync(schemaPath)) {
        const data: SchemaField[] = JSON.parse(fs.readFileSync(schemaPath, "utf8"));
        return new Schema(data);
      }
    }

    return null;
  }

  getHeader(): DbcHeader | null {
    return this.header;
  }

  getRows(): DbcRow[] {
    return this.rows;
  }

  getSchema(): Schema | null {
    return this.schema;
  }

  private parseStringBlock(buffer: Buffer): Record<number, string> {
    const strings: Record<number, string> = {};
    let start = 0;

    for (let i = 0; i < buffer.length; i++) {
      if (buffer[i] === 0) {
        strings[start] = buffer.toString("utf8", start, i);
        start = i + 1;
      }
    }

    return strings;
  }

  private readHeader(buffer: Buffer): DbcHeader {
    if (buffer.length < HEADER_SIZE) {
      throw new Error(`File too small to be a valid DBC: '${this.filePath}' (${buffer.length} bytes)`);
    }
    const signature = buffer.toString("utf8", 0, 4);
    if (signature !== "WDBC") {
      throw new Error(`Invalid DBC signature in '${this.filePath}' (expected WDBC, got '${signature}')`);
    }
    if (buffer.readUInt32LE(0) !== MAGIC_NUMBER) {
      throw new Error(`Invalid magic number in '${this.filePath}'`);
    }

    return {
      signature,
      recordCount: buffer.readUInt32LE(4),
      fieldCount: buffer.readUInt32LE(8),
      recordSize: buffer.readUInt32LE(12),
      stringBlockSize: buffer.readUInt32LE(16),
    };
  }

  private readWithSchema(
    recordBlock: Buffer,
    strings: Record<number, string>,
    header: DbcHeader,
    schema: Schema
  ): DbcRow[] {
    const { recordCount, recordSize } = header;
    const fields = schema.getFields();
    const rows: DbcRow[] = [];

    for (let i = 0; i < recordCount; i++) {
      const row: DbcRow = {};
      const record = recordBlock.subarray(i * recordSize, (i + 1) * recordSize);
      let pointer = 0;

      for (const [index, field] of fields.entries()) {
        const colName = field.name || `field_${index + 1}`;

        if (pointer >= recordSize) break;

        const remaining = recordSize - pointer;
        let value: string | number;
        switch (field.type) {
          case "int":
            if (remaining < 4) { pointer = recordSize; continue; }
            value = record.readInt32LE(pointer);
            pointer += 4;
            break;
          case "uint":
            if (remaining < 4) { pointer = recordSize; continue; }
            value = record.readUInt32LE(pointer);
            pointer += 4;
            break;
          case "float":
            if (remaining < 4) { pointer = recordSize; continue; }
            value = record.readFloatLE(pointer);
            pointer += 4;
            break;
          case "byte":
            value = record.readInt8(pointer);
            pointer += 1;
            break;
          case "string":
            if (remaining < 4) { pointer = recordSize; continue; }
            value = strings[record.readUInt32LE(pointer)] ?? "";
            pointer += 4;
            break;
          case "null":
          case "localization":
            continue;
          default:
            if (remaining < 4) { pointer = recordSize; continue; }
            value = record.readInt32LE(pointer);
            pointer += 4;
            break;
        }

        row[colName] = value;
      }

      rows.push(row);
    }

    return rows;
  }

  private readRaw(
    recordBlock: Buffer,
    strings: Record<number, string>,
    header: DbcHeader
  ): DbcRow[] {
    const { recordCount, fieldCount, recordSize, stringBlockSize } = header;
    const rows: DbcRow[] = [];
    const fieldSize = Math.floor(recordSize / fieldCount);

    for (let i = 0; i < recordCount; i++) {
      const row: DbcRow = {};
      const record = recordBlock.subarray(i * recordSize, (i + 1) * recordSize);

      if (fieldSize === 4) {
        for (let f = 0; f < fieldCount; f++) {
          const offset = f * 4;
          if (offset + 4 > recordSize) break;
          const raw = record.readUInt32LE(offset);
          if (stringBlockSize > 1 && raw < stringBlockSize && raw in strings) {
            row[`field_${f}`] = strings[raw];
          } else {
            row[`field_${f}`] = record.readInt32LE(offset);
          }
        }
      } else {
        let pointer = 0;
        for (let f = 0; f < fieldCount && pointer < recordSize; f++) {
          const remaining = recordSize - pointer;
          if (remaining >= 4) {
            const raw = record.readUInt32LE(pointer);
            if (stringBlockSize > 1 && raw < stringBlockSize && raw in strings) {
              row[`field_${f}`] = strings[raw];
            } else {
              row[`field_${f}`] = record.readInt32LE(pointer);
            }
            pointer += 4;
          } else {
            row[`field_${f}`] = record.readUInt8(pointer);
            pointer += 1;
          }
        }
      }

      rows.push(row);
    }

    return rows;
  }

  read(): DbcRow[] {
    const buffer = fs.readFileSync(this.filePath);
    this.header = this.readHeader(buffer);

    const { recordSize, stringBlockSize, fieldCount } = this.header;
    const stringBlockPosition = buffer.length - stringBlockSize;
    const strings = this.parseStringBlock(buffer.subarray(stringBlockPosition));
    const recordBlock = buffer.subarray(HEADER_SIZE, stringBlockPosition);

    if (this.schema) {
      this.rows = this.readWithSchema(recordBlock, strings, this.header, this.schema);
    } else {
      this.rows = this.readRaw(recordBlock, strings, this.header);
    }

    return this.rows;
  }

  toJSON(): DbcRow[] {
    return this.read();
  }

  static fromFile(filePath: string, options: ReadOptions = {}): DbcRow[] {
    const dbcName = path.basename(filePath, ".dbc").toLowerCase();

    let schema: Schema | string | undefined;
    if (!options.raw) {
      schema = options.schema ?? `azerothcore/${dbcName}`;
    }

    const reader = new DbcReader(filePath, schema, options.schemaDir);
    return reader.read();
  }
}

export function readDbc(filePath: string, options: ReadOptions = {}): DbcRow[] {
  return DbcReader.fromFile(filePath, options);
}
