import { getTableName, is } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { EXPORT_COVERAGE } from './account-repository';
import * as schema from './schema';

describe('account export coverage', () => {
  it('decides, for every table, what the export holds of it or why it stays out', () => {
    const tables = Object.values(schema)
      .filter((value) => is(value, PgTable))
      .map((table) => getTableName(table))
      .sort();
    const exported = Object.keys(EXPORT_COVERAGE.exported);
    const leftOut = Object.keys(EXPORT_COVERAGE.leftOut);
    expect(exported.filter((name) => leftOut.includes(name))).toEqual([]);
    // A table missing here: decide in account-repository.ts whether it holds the person's rows.
    expect([...exported, ...leftOut].sort()).toEqual(tables);
  });
});
