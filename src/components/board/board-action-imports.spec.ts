/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { appSources, moduleNamed, moduleNamingsOf } from '@/test-utils/app-sources';
import type { AppSource, ModuleNaming } from '@/test-utils/app-sources';
import { lineOf } from '@/test-utils/repository-sources';

/**
 * Scans of the app's sources for what `useBoardAction` exists to stop being
 * forgotten: a Server Action the board calls, imported past the entries
 * that list it or run past `useBoardAction`, and a board component saying
 * a failure in an error toast of its own.
 *
 * They are searches of text, and each says below what it searches for. A
 * path put together at run time is not found. A comment that quotes such a
 * path is found: reword it.
 */

/** The module of `BOARD_ACTIONS`, as a path from `src`: the one that imports the Server Actions. */
const ENTRIES = 'components/board/board-action-entries.ts';
/** `useBoardAction`'s module: the one that runs an entry, and says its failure in a toast. */
const RUN = 'components/board/use-board-action.ts';
const BOARD_COMPONENTS = 'components/board/';

/** The directive that makes a module's exports Server Actions. */
const USE_SERVER = /^['"]use server['"];?\s*$/m;
/** A module of the board's own Server Actions, by where it is and what it is called. */
const BOARD_ACTION_MODULE_PATH = /^lib\/actions\/board-[\w-]+\.ts$/;
/** `toast.error` given anything but one plain string, whole and written on the spot. */
const FAILURE_IN_A_RAW_TOAST = /toast\.error(?!\(\s*(?:'[^'\n]*'|"[^"\n]*"|`[^`$\n]*`)\s*\))/g;
/** A named import, whole. Blanked before the entries are looked for, since importing them is no use of them. */
const NAMED_IMPORT = /import (?:type )?\{[^}]*\} from ['"][^'"\n]+['"]/g;
/** `BOARD_ACTIONS` anywhere but as what `useBoardAction` is handed an entry of. */
const ENTRIES_PAST_THE_RUN = /(?<!useBoardAction\(\s*)\bBOARD_ACTIONS\b/g;

/** The sources marked `'use server'`: the modules whose exports are Server Actions. */
const actionSources = (sources: AppSource[]): AppSource[] =>
  sources.filter(({ source }) => USE_SERVER.test(source));

const names = (sources: AppSource[]): string[] => sources.map(({ path }) => moduleNamed(path));

/** Each place a source names one of the modules in a quoted path, whatever comes before the file name. */
const namingsOf = (source: string, modules: string[]): ModuleNaming[] =>
  moduleNamingsOf(source).filter(({ module }) => modules.includes(module));

/** The lines of a source a pattern matches on. */
const linesOf = (source: string, pattern: RegExp): number[] =>
  [...source.matchAll(pattern)].map(({ index }) => lineOf(source, index));

/** The lines of a source that use the entries without handing one to `useBoardAction`. */
const entriesPastTheRun = (source: string): number[] =>
  linesOf(
    source.replace(NAMED_IMPORT, (statement) => statement.replace(/[^\n]/g, ' ')),
    ENTRIES_PAST_THE_RUN
  );

describe('how the scans read a source', () => {
  it('takes a module to hold Server Actions when it is marked use server', () => {
    const sources = [
      { path: 'lib/actions/board-actions.ts', source: "/* header */\n'use server';\n" },
      { path: 'lib/actions/board-action-helpers.ts', source: "import 'server-only';\n" },
      { path: 'lib/utils/verify-turnstile.ts', source: '"use server"\n' },
      { path: 'components/board/board.tsx', source: "'use client';\n" },
    ];

    expect(names(actionSources(sources))).toEqual(['board-actions', 'verify-turnstile']);
  });

  it('sees a module named with an alias, a relative path, an extension or backticks', () => {
    const source = [
      "import { kickBoardMemberAction } from '@/lib/actions/board-moderation-actions';",
      'import * as board from "../../lib/actions/board-actions";',
      "export { postBoardMessageAction } from '@/app/lib/actions/board-actions';",
      'const later = await import(`@/lib/actions/board-actions.ts`);',
      "import type { Result } from '@/lib/actions/board-moderation-actions';",
    ].join('\n');
    const modules = ['board-actions', 'board-moderation-actions'];

    expect(namingsOf(source, modules).map(({ line }) => line)).toEqual([1, 2, 3, 4, 5]);
  });

  it('passes over a module that only shares part of a name, and a name that is no path', () => {
    const source = [
      "import { boardActions } from './old-board-actions';",
      "import { runBoardAction } from '@/lib/actions/board-action-helpers';",
      "const key = 'board-actions';",
    ].join('\n');

    expect(namingsOf(source, ['board-actions'])).toEqual([]);
  });

  it('sees toast.error given a failure’s words, bare, wrapped, or as a callback', () => {
    const source = [
      'toast.error(result.error);',
      'const say = ({ error }) => toast.error(error);',
      'run(change, done, toast.error);',
      'toast.error(`${result.error}`);',
      "toast.error('Not sent: ' + result.error);",
    ].join('\n');

    expect(linesOf(source, FAILURE_IN_A_RAW_TOAST)).toEqual([1, 2, 3, 4, 5]);
  });

  it('passes over toast.error given one plain string', () => {
    const source = ["toast.error('Enter a title.');", 'toast.error(`Enter a title.`);'].join('\n');

    expect(linesOf(source, FAILURE_IN_A_RAW_TOAST)).toEqual([]);
  });
});

describe('how the scans read a use of the entries', () => {
  it('sees an entry used without the run: called, taken apart, or handed on', () => {
    const source = [
      "import { BOARD_ACTIONS } from './board-action-entries';",
      'const result = await BOARD_ACTIONS.kick.action({ userId });',
      'const { vote } = BOARD_ACTIONS;',
      'Object.values(BOARD_ACTIONS).map(runEntry);',
      'useOtherRun(BOARD_ACTIONS.kick);',
    ].join('\n');

    expect(entriesPastTheRun(source)).toEqual([2, 3, 4, 5]);
  });

  it('passes over an entry handed to useBoardAction, and the import of the entries', () => {
    const source = [
      'import {',
      '  BOARD_ACTIONS,',
      '  REPORT_NOT_SENT,',
      "} from './board-action-entries';",
      'const vote = useBoardAction(BOARD_ACTIONS.vote);',
      'const kick = useBoardAction(',
      "  BOARD_ACTIONS.kick, { at: 'reportedMembers' });",
    ].join('\n');

    expect(entriesPastTheRun(source)).toEqual([]);
  });
});

describe('the Server Actions the board calls', () => {
  const sources = appSources();
  const everyActionModule = names(actionSources(sources));
  const entries = sources.find(({ path }) => path === ENTRIES)?.source ?? '';
  /** The modules of Server Actions the entries import. */
  const held = [...new Set(namingsOf(entries, everyActionModule).map(({ module }) => module))];
  /** The board's own: marked `'use server'` and named `board-*`, directly under `lib/actions`. */
  const boardsOwn = names(
    actionSources(sources).filter(({ path }) => BOARD_ACTION_MODULE_PATH.test(path))
  );
  const boardComponents = sources.filter(
    ({ path }) => path.startsWith(BOARD_COMPONENTS) && path !== ENTRIES
  );

  it('include the two modules of the board’s own actions the scan knows by name', () => {
    expect(boardsOwn).toEqual(
      expect.arrayContaining(['board-actions', 'board-moderation-actions'])
    );
  });

  it('are imported by the entries, every board-* module of them', () => {
    expect(
      boardsOwn.filter((module) => !held.includes(module)),
      'Give each of the module’s actions an entry in BOARD_ACTIONS.'
    ).toEqual([]);
  });

  it('are named by no other source, for the modules the entries import', () => {
    const elsewhere = sources
      .filter(({ path }) => path !== ENTRIES)
      .flatMap(({ path, source }) =>
        namingsOf(source, held).map(({ module, line }) => `${path}:${line} names ${module}`)
      );

    expect(elsewhere, 'Run the action with useBoardAction, from its entry.').toEqual([]);
  });

  it('reach a board component through the entries: none names a use-server module', () => {
    const direct = boardComponents.flatMap(({ path, source }) =>
      namingsOf(source, everyActionModule).map(
        ({ module, line }) => `${path}:${line} names ${module}`
      )
    );

    expect(direct, 'Give the action an entry in BOARD_ACTIONS and run it from there.').toEqual([]);
  });

  it('are run by useBoardAction alone: no other source uses an entry but to hand it one', () => {
    const past = sources
      .filter(({ path }) => path !== ENTRIES && path !== RUN)
      .flatMap(({ path, source }) => entriesPastTheRun(source).map((line) => `${path}:${line}`));

    expect(past, 'Hand the entry to useBoardAction and run it from there.').toEqual([]);
  });

  it('have their failures said by useBoardAction: no board component hands toast.error anything but one plain string', () => {
    const raw = boardComponents
      .filter(({ path }) => path !== RUN)
      .flatMap(({ path, source }) =>
        linesOf(source, FAILURE_IN_A_RAW_TOAST).map((line) => `${path}:${line}`)
      );

    expect(raw, 'List the action as said in a toast, and leave the failure to its run.').toEqual(
      []
    );
  });
});
