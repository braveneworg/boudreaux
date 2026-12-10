/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/**
 * Proves that `<root>/src/app` holds only routes and the files one route uses
 * (ADR-0031). Two rules:
 *
 * 1. Every folder directly under `src/app` leads to a page or a route handler,
 *    except the folders named in `NON_ROUTE_APP_FOLDERS`.
 * 2. A file under `src/app` that is not itself a route file is imported by
 *    production code only from inside its owning route folder: the nearest
 *    parent folder that holds a route file. Specs are not production code, and
 *    an import of a route file itself is outside this rule.
 *
 * The adjacent spec fails the gate on any violation.
 */
import { readdirSync, readFileSync } from 'fs';
import { join, posix } from 'path';

import ts from 'typescript';

export interface AppDirectoryReport {
  violations: string[];
}

/** Folders directly under `src/app` that may hold no route. */
export const NON_ROUTE_APP_FOLDERS: readonly string[] = ['fonts'];

const APP_DIR = 'src/app';
const APP_ALIAS = '@/app/';
const ADR = 'docs/adr/0031-the-app-directory-holds-routes-and-what-one-route-uses.md';

const SOURCE_FILE = /\.tsx?$/;
const SPEC_FILE = /\.spec\.tsx?$/;
const DOTFILE = /(^|\/)\.[^/]+$/;
/** A file that makes its folder a reachable route. */
const ROUTE_ENTRY = /\/(page|route)\.[jt]sx?$/;
/** Every App Router file convention; a folder holding one is a route folder. */
const ROUTE_FILE =
  /\/(page|layout|route|default|template|loading|error|not-found|global-error|forbidden|unauthorized|manifest|sitemap|robots|icon|apple-icon|opengraph-image|twitter-image)\.[jt]sx?$/;

const listFiles = (root: string, folder: string): string[] => {
  try {
    return readdirSync(join(root, folder), { encoding: 'utf8', recursive: true })
      .map((entry) => `${folder}/${entry}`)
      .sort();
  } catch {
    return [];
  }
};

const isProductionSource = (path: string): boolean =>
  SOURCE_FILE.test(path) && !SPEC_FILE.test(path);

const listTopLevelFolders = (root: string): string[] => {
  try {
    return readdirSync(join(root, APP_DIR), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map(({ name }) => name)
      .sort();
  } catch {
    return [];
  }
};

/** Rule 1: the top-level folders that hold files but lead to no route. */
const findFoldersWithoutRoutes = (root: string, appFiles: string[]): string[] =>
  listTopLevelFolders(root)
    .filter((name) => !NON_ROUTE_APP_FOLDERS.includes(name))
    .filter((name) => {
      const files = appFiles.filter(
        (path) => path.startsWith(`${APP_DIR}/${name}/`) && !DOTFILE.test(path)
      );

      return files.length > 0 && !files.some((path) => ROUTE_ENTRY.test(path));
    })
    .map(
      (name) =>
        `${APP_DIR}/${name}: holds no page or route handler; code shared between routes lives outside ${APP_DIR} (${ADR})`
    );

/** The path an import specifier names, when it can point into `src/app`. */
const toSourcePath = (importer: string, specifier: string): string | undefined => {
  if (specifier.startsWith(APP_ALIAS)) {
    return `${APP_DIR}/${specifier.slice(APP_ALIAS.length)}`;
  }

  return specifier.startsWith('.') ? posix.join(posix.dirname(importer), specifier) : undefined;
};

/** The colocated (non-route) file under `src/app` an import resolves to. */
const resolveColocatedFile = (
  importer: string,
  specifier: string,
  colocatedFiles: ReadonlySet<string>
): string | undefined => {
  const path = toSourcePath(importer, specifier);

  if (path === undefined) {
    return undefined;
  }

  return [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`, `${path}/index.tsx`].find(
    (candidate) => colocatedFiles.has(candidate)
  );
};

/** The nearest folder at or above `folder` that holds a route file. */
const owningRouteFolder = (folder: string, routeFolders: ReadonlySet<string>): string =>
  folder === APP_DIR || routeFolders.has(folder)
    ? folder
    : owningRouteFolder(posix.dirname(folder), routeFolders);

/** Rule 2: production imports of a colocated file from outside its route. */
const findImportsAcrossRoutes = (root: string, appFiles: string[]): string[] => {
  const colocatedFiles = new Set(
    appFiles.filter((path) => isProductionSource(path) && !ROUTE_FILE.test(path))
  );
  const routeFolders = new Set(
    appFiles.filter((path) => ROUTE_FILE.test(path)).map((path) => posix.dirname(path))
  );

  return listFiles(root, 'src')
    .filter(isProductionSource)
    .flatMap((importer) =>
      ts
        .preProcessFile(readFileSync(join(root, importer), 'utf8'), true, true)
        .importedFiles.map(({ fileName }) =>
          resolveColocatedFile(importer, fileName, colocatedFiles)
        )
        .filter((target): target is string => target !== undefined)
        .map((target) => ({
          target,
          owner: owningRouteFolder(posix.dirname(target), routeFolders),
        }))
        .filter(({ owner }) => !importer.startsWith(`${owner}/`))
        .map(
          ({ target, owner }) =>
            `${importer}: imports ${target}, which belongs to ${owner}; code shared between routes lives outside ${APP_DIR} (${ADR})`
        )
    );
};

/**
 * Check `<root>/src/app` against both rules and list what breaks them, sorted
 * and without duplicates.
 */
export const checkAppDirectory = (root: string): AppDirectoryReport => {
  const appFiles = listFiles(root, APP_DIR);

  return {
    violations: [
      ...new Set([
        ...findFoldersWithoutRoutes(root, appFiles),
        ...findImportsAcrossRoutes(root, appFiles),
      ]),
    ].sort(),
  };
};
