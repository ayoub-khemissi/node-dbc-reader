import type { SchemaField } from "./types";

export class Schema {
  private fields: SchemaField[];

  constructor(fields: SchemaField[]) {
    this.fields = fields;
  }

  getFields(): SchemaField[] {
    return this.fields;
  }
}
