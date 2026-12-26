/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  applyDeleteRules,
  bindModels,
  boundModel,
  type MODEL_DEFINITIONS,
  type ModelKey,
} from '@fakefour/data-models';
import mongoose, { type Connection, type Model } from 'mongoose';

import { toRow, type Row } from '@/lib/repositories/_internal/stored-rows';

import { requireNamed, type RowFilter } from './filters';

type Definition<K extends ModelKey> = (typeof MODEL_DEFINITIONS)[K]['definition'];

/** The fields every new row must give: those required, that no default fills in. */
type GivenField<D> = {
  [F in keyof D]-?: D[F] extends { readonly required: true }
    ? D[F] extends { readonly default: unknown }
      ? never
      : F
    : never;
}[keyof D];

/** A row to store. One chosen id is given as `_id`; what is left out gets its default. */
export type NewRow<K extends ModelKey> = Partial<Omit<Row<K>, 'id'>> &
  Pick<Row<K>, Exclude<GivenField<Definition<K>>, '_id'> & keyof Row<K>> & { _id?: string };

type Sort<K extends ModelKey> = Partial<Record<Exclude<keyof Row<K>, 'id'> | '_id', 1 | -1>>;

/**
 * The database as the programs around the application use it: the seeds, the
 * maintenance scripts and the end-to-end specs. Rows go in and come out as
 * the application reads them, ids as text. A filter that names nothing is
 * refused; `EVERY_ROW` is how to mean it.
 */
export interface ToolDatabase {
  /** Store one row, and answer it as it was stored. */
  create: <K extends ModelKey>(model: K, row: NewRow<K>) => Promise<Row<K>>;
  /** Store several rows, and answer them in the order given. */
  createMany: <K extends ModelKey>(model: K, rows: Array<NewRow<K>>) => Promise<Array<Row<K>>>;
  /** Every row matched, in the order asked for, else by id. */
  find: <K extends ModelKey>(
    model: K,
    filter: RowFilter<K>,
    sort?: Sort<K>
  ) => Promise<Array<Row<K>>>;
  /** The first row matched by id, or null. */
  findOne: <K extends ModelKey>(model: K, filter: RowFilter<K>) => Promise<Row<K> | null>;
  /** The first row matched by id. @throws When there is none. */
  get: <K extends ModelKey>(model: K, filter: RowFilter<K>) => Promise<Row<K>>;
  /** How many rows are matched. */
  count: <K extends ModelKey>(model: K, filter: RowFilter<K>) => Promise<number>;
  /** Set these fields on every row matched. */
  update: <K extends ModelKey>(
    model: K,
    filter: RowFilter<K>,
    changes: Partial<Omit<Row<K>, 'id'>>
  ) => Promise<void>;
  /** Remove the rows matched by the delete rules, all or none. @throws When a rule forbids it. */
  remove: <K extends ModelKey>(model: K, filter: RowFilter<K>) => Promise<void>;
  /** Remove the rows matched, and every row that would have forbidden it. */
  purge: <K extends ModelKey>(model: K, filter: RowFilter<K>) => Promise<void>;
  /** The connection itself, for a command no row method offers. */
  connection: () => Promise<Connection>;
  /** Close the connection, if one was opened; the next use opens another. */
  close: () => Promise<void>;
}

/** The database at `url`, connected on first use. The caller closes it. */
export const openDatabase = (url: string): ToolDatabase => {
  let opening: Promise<Connection> | undefined;

  const connection = (): Promise<Connection> => {
    opening ??= bindModels(mongoose.createConnection())
      .openUri(url, { autoIndex: false, autoCreate: false })
      .catch((error: unknown) => {
        // Nothing is open: the next use tries again, and there is nothing to close.
        opening = undefined;
        throw error;
      });
    return opening;
  };
  // A filter's values are cast by the schema, which also refuses a field it does not name.
  const modelOf = async (key: ModelKey): Promise<Model<Record<string, unknown>>> => {
    const model: unknown = boundModel(await connection(), key);
    // Safe: the same model, its document type widened so one function serves every key.
    return model as Model<Record<string, unknown>>;
  };

  const database: ToolDatabase = {
    create: async (model, row) => {
      const [created] = await database.createMany(model, [row]);
      return created;
    },
    createMany: async (model, rows) => {
      const created = await (await modelOf(model)).insertMany(rows);
      return created.map((document) => toRow(model, document.toObject()));
    },
    find: async (model, filter, sort) => {
      const named = requireNamed(model, filter);
      const found = await (
        await modelOf(model)
      )
        .find(named)
        .sort({ ...sort, _id: 1 })
        .lean();
      return found.map((document) => toRow(model, document));
    },
    findOne: async (model, filter) => {
      const named = requireNamed(model, filter);
      const found = await (await modelOf(model)).findOne(named).sort({ _id: 1 }).lean();
      return found ? toRow(model, found) : null;
    },
    get: async (model, filter) => {
      const found = await database.findOne(model, filter);
      if (!found) throw new Error(`No ${model} matches ${JSON.stringify(filter)}`);
      return found;
    },
    count: async (model, filter) => {
      const named = requireNamed(model, filter);
      return (await modelOf(model)).countDocuments(named);
    },
    update: async (model, filter, changes) => {
      const named = requireNamed(model, filter);
      await (await modelOf(model)).updateMany(named, { $set: changes });
    },
    remove: async (model, filter) => {
      const opened = await connection();
      const named = requireNamed(model, filter);
      await opened.transaction((session) =>
        applyDeleteRules(opened, model, named, { session, restricted: 'refuse' })
      );
    },
    // In no transaction: the schema package removes a parent first and what
    // points at it by its link, so a row the application's background work
    // stores meanwhile goes with the rest. A transaction would not see it.
    purge: async (model, filter) => {
      const opened = await connection();
      const named = requireNamed(model, filter);
      await applyDeleteRules(opened, model, named, { session: null, restricted: 'take' });
    },
    connection,
    close: async () => {
      const opened = opening;
      opening = undefined;
      await (await opened)?.close();
    },
  };
  return database;
};
