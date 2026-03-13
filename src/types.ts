export type FieldType = "int" | "uint" | "float" | "byte" | "string" | "null" | "localization";

export interface SchemaField {
  name: string;
  type: FieldType;
}

export interface DbcHeader {
  signature: string;
  recordCount: number;
  fieldCount: number;
  recordSize: number;
  stringBlockSize: number;
}

export type DbcRow = Record<string, string | number>;

export type OutputFormat = "json" | "sql";

export interface ReadOptions {
  schema?: string;
  schemaDir?: string;
  raw?: boolean;
}
