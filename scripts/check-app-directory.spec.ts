/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';

import { checkAppDirectory, NON_ROUTE_APP_FOLDERS } from './check-app-directory';

const REPO_ROOT = join(__dirname, '..');

/** A throwaway project tree: relative path -> file contents. */
type Tree = Record<string, string>;

const PAGE = 'export default function Page() {\n  return null;\n}\n';
const MODULE = 'export const value = 1;\n';

const importing = (...specifiers: string[]): string =>
  `${specifiers.map((specifier, index) => `import { value as v${index} } from '${specifier}';`).join('\n')}\n\nexport const used = 1;\n`;

/** A tree that keeps both rules: routes, colocated files and shared code. */
const projectTree = (): Tree => ({
  'src/app/layout.tsx': PAGE,
  'src/app/page.tsx': PAGE,
  'src/app/fonts/body.woff2': '',
  'src/app/(marketing)/about/page.tsx': PAGE,
  'src/app/api/tours/route.ts': MODULE,
  'src/app/tours/page.tsx': importing('./components/tour-list', '@/components/ui/button'),
  'src/app/tours/[tourId]/page.tsx': importing('@/app/tours/components/tour-list'),
  'src/app/tours/components/tour-list.tsx': MODULE,
  'src/app/tours/_hooks/use-tours-query.ts': importing('@/app/api/tours/route'),
  'src/components/ui/button.tsx': MODULE,
  'src/lib/utils/format.ts': MODULE,
});

let root = '';

const writeFile = (relativePath: string, contents: string): void => {
  const target = join(root, relativePath);

  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, contents);
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'app-directory-'));
  Object.entries(projectTree()).forEach(([relativePath, contents]) =>
    writeFile(relativePath, contents)
  );
});

afterEach(() => {
  rmSync(root, { force: true, recursive: true });
});

describe('checkAppDirectory', () => {
  it('passes a tree of routes, colocated files and shared code outside the app folder', () => {
    expect(checkAppDirectory(root).violations).toEqual([]);
  });

  it('reports nothing for a tree with no app folder', () => {
    rmSync(join(root, 'src/app'), { force: true, recursive: true });

    expect(checkAppDirectory(root).violations).toEqual([]);
  });

  describe('top-level folders', () => {
    it('flags a top-level folder that leads to no page or route handler', () => {
      writeFile('src/app/components/ui/button.tsx', MODULE);

      expect(checkAppDirectory(root).violations).toEqual([
        expect.stringContaining('src/app/components: holds no page or route handler'),
      ]);
    });

    it('names the decision record in the violation', () => {
      writeFile('src/app/components/ui/button.tsx', MODULE);

      expect(checkAppDirectory(root).violations).toEqual([
        expect.stringContaining(
          'docs/adr/0031-the-app-directory-holds-routes-and-what-one-route-uses.md'
        ),
      ]);
    });

    it('flags a top-level folder whose only route file is a layout', () => {
      writeFile('src/app/shell/layout.tsx', PAGE);

      expect(checkAppDirectory(root).violations).toEqual([
        expect.stringContaining('src/app/shell: holds no page or route handler'),
      ]);
    });

    it('accepts a route group whose page sits several folders down', () => {
      writeFile('src/app/(account)/settings/profile/page.tsx', PAGE);

      expect(checkAppDirectory(root).violations).toEqual([]);
    });

    it('ignores a top-level folder that holds only dotfiles', () => {
      writeFile('src/app/leftover/.DS_Store', '');

      expect(checkAppDirectory(root).violations).toEqual([]);
    });

    it('exempts exactly the fonts folder', () => {
      expect(NON_ROUTE_APP_FOLDERS).toEqual(['fonts']);
    });
  });

  describe('imports of colocated files', () => {
    it('flags an aliased import from another route', () => {
      writeFile('src/app/releases/page.tsx', importing('@/app/tours/components/tour-list'));

      expect(checkAppDirectory(root).violations).toEqual([
        expect.stringContaining(
          'src/app/releases/page.tsx: imports src/app/tours/components/tour-list.tsx, which belongs to src/app/tours'
        ),
      ]);
    });

    it('flags a relative import from another route', () => {
      writeFile('src/app/releases/page.tsx', importing('../tours/components/tour-list'));

      expect(checkAppDirectory(root).violations).toEqual([
        expect.stringContaining(
          'src/app/releases/page.tsx: imports src/app/tours/components/tour-list.tsx, which belongs to src/app/tours'
        ),
      ]);
    });

    it('flags an import from shared code outside the app folder', () => {
      writeFile('src/lib/utils/tour-names.ts', importing('@/app/tours/components/tour-list'));

      expect(checkAppDirectory(root).violations).toEqual([
        expect.stringContaining(
          'src/lib/utils/tour-names.ts: imports src/app/tours/components/tour-list.tsx'
        ),
      ]);
    });

    it('flags a dynamic import from another route', () => {
      writeFile(
        'src/app/releases/page.tsx',
        "export const load = () => import('@/app/tours/components/tour-list');\n"
      );

      expect(checkAppDirectory(root).violations).toEqual([
        expect.stringContaining('src/app/releases/page.tsx: imports'),
      ]);
    });

    it('flags an import by a route in another route group at the same URL', () => {
      writeFile(
        'src/app/(staff)/tours/drafts/page.tsx',
        importing('@/app/tours/_hooks/use-tours-query')
      );

      expect(checkAppDirectory(root).violations).toEqual([
        expect.stringContaining(
          'src/app/(staff)/tours/drafts/page.tsx: imports src/app/tours/_hooks/use-tours-query.ts'
        ),
      ]);
    });

    it('gives a nested route its own files, closed to the route above it', () => {
      writeFile('src/app/tours/[tourId]/venue-map.tsx', MODULE);
      writeFile('src/app/tours/tour-summary.tsx', importing('./[tourId]/venue-map'));

      expect(checkAppDirectory(root).violations).toEqual([
        expect.stringContaining(
          'src/app/tours/tour-summary.tsx: imports src/app/tours/[tourId]/venue-map.tsx, which belongs to src/app/tours/[tourId]'
        ),
      ]);
    });

    it('lets a nested route import a file of the route above it', () => {
      writeFile(
        'src/app/tours/[tourId]/edit/page.tsx',
        importing('@/app/tours/components/tour-list')
      );

      expect(checkAppDirectory(root).violations).toEqual([]);
    });

    it('does not count a spec as an importer', () => {
      writeFile(
        'src/app/(marketing)/about/page.spec.tsx',
        importing('@/app/tours/components/tour-list')
      );

      expect(checkAppDirectory(root).violations).toEqual([]);
    });

    it('leaves an import of a route file itself outside the rule', () => {
      writeFile('src/hooks/use-tours-query.ts', importing('@/app/api/tours/route'));

      expect(checkAppDirectory(root).violations).toEqual([]);
    });

    it('reports one import once, however many times the file repeats it', () => {
      writeFile(
        'src/app/releases/page.tsx',
        importing('@/app/tours/components/tour-list', '@/app/tours/components/tour-list')
      );

      expect(checkAppDirectory(root).violations).toHaveLength(1);
    });
  });
});

describe('this repository', () => {
  it('keeps the app folder to routes and the files one route uses', () => {
    expect(checkAppDirectory(REPO_ROOT).violations).toEqual([]);
  });
});
