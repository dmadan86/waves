import fs from 'node:fs';
import path from 'node:path';

import { site } from './site';

/**
 * The OpenAPI document the reference section is generated from, with its first
 * `servers` entry pointed at whichever API this deployment actually documents.
 *
 * The generator reads a file off disk and has no hook to rewrite it, and the
 * prose can be templated (`markdown.preprocessor`) while the spec cannot. So
 * the spec is copied to a build-only location with the server URL substituted,
 * and the generator is pointed at the copy. Without this, a self-hosted help
 * site would document its own product against `api.wavs.co.in` — the one
 * mistake in these pages that costs somebody a whole afternoon.
 *
 * Called from docusaurus.config.ts, which runs once per build.
 */

const PREPARED_DIR = '.openapi';
const PREPARED_FILE = 'waves.yaml';

/** Thrown when the document is not shaped the way the rewrite below can read. */
class SpecServerError extends Error {
  constructor(specPath: string, problem: string) {
    super(
      `Could not point ${specPath} at ${site.apiUrl}: ${problem}.\n` +
        'The reference would have been generated against whatever host the ' +
        'document names, which for a self-hosted Waves is the wrong one.\n' +
        'Either give the document a top-level `servers:` list whose first ' +
        'entry has a literal `url:` line, or teach ' +
        'apps/docs/src/config/openapi.ts to read the shape it does have.',
    );
    this.name = 'SpecServerError';
  }
}

/**
 * Replace the `url:` of the first entry in a top-level `servers:` list, and
 * drop that entry's `variables:` block if it has one.
 *
 * The API's document describes itself with a `{protocol}://{host}` template.
 * Once the template is replaced by one address, the variables name nothing and
 * the reference would show inputs that do not change the URL.
 *
 * A line rewrite rather than a YAML round-trip, because parsing and
 * re-emitting the document would reformat and reorder somebody else's file for
 * the sake of one string. It is therefore narrow — but it is loud about being
 * narrow: anything it cannot read throws instead of passing the original
 * through, because a reference that quietly documents the wrong host is the
 * failure this whole function exists to prevent.
 */
function withServerUrl(source: string, specPath: string, url: string): string {
  const lines = source.split('\n');

  const start = lines.findIndex((line) => /^servers:\s*(#.*)?$/.test(line));
  if (start === -1) {
    throw new SpecServerError(specPath, 'it has no top-level `servers:` block');
  }

  // The block runs until the next top-level key. Anything indented, blank or a
  // comment still belongs to it.
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i] as string;
    if (line.trim() !== '' && !/^[\s#]/.test(line)) {
      end = i;
      break;
    }
  }

  /*
   * The first `url:` inside the block, wherever it sits in the first entry.
   * `- description:` may come first, and often does; what must not happen is
   * reaching past the first entry into the second server's url, so the search
   * stops at the second `- ` item.
   */
  let urlLine = -1;
  let items = 0;
  let itemIndent = -1;
  let entryEnd = end;
  for (let i = start + 1; i < end; i += 1) {
    const line = lines[i] as string;
    // Only dashes at the first server's own depth start a server; deeper ones
    // are lists inside it, such as a variable's `enum`.
    if (/^\s*-\s/.test(line) && (itemIndent === -1 || line.search(/\S/) === itemIndent)) {
      itemIndent = line.search(/\S/);
      items += 1;
      if (items > 1) {
        entryEnd = i;
        break;
      }
    }
    if (urlLine === -1 && /^(\s*(?:-\s+)?)url:\s*\S/.test(line)) urlLine = i;
  }

  if (urlLine === -1) {
    throw new SpecServerError(
      specPath,
      items === 0
        ? 'its `servers:` block has no entries'
        : 'the first server has no plain `url:` line (an inline `- {url: …}` ' +
            'is not something this rewrite can read)',
    );
  }

  const prefix = (lines[urlLine] as string).match(/^(\s*(?:-\s+)?)url:\s*/)?.[0] ?? '';
  lines[urlLine] = `${prefix}${url}`;

  // `variables:` sits at the entry's own key depth; everything deeper is its body.
  const depth = prefix.length - 'url: '.length;
  const from = lines.findIndex(
    (line, i) =>
      i > start && i < entryEnd && new RegExp(`^ {${depth}}variables:\\s*(#.*)?$`).test(line),
  );
  if (from !== -1) {
    let to = from + 1;
    while (
      to < entryEnd &&
      ((lines[to] as string).trim() === '' || (lines[to] as string).search(/\S/) > depth)
    ) {
      to += 1;
    }
    lines.splice(from, to - from);
  }

  return lines.join('\n');
}

/**
 * Where the generator should read the spec from, relative to the site root.
 *
 * Paths resolve against `process.cwd()` rather than this file: every Docusaurus
 * command runs from the site directory, and `__dirname` is not defined when the
 * config is loaded as ESM.
 */
export function prepareOpenApiSpec(): string {
  const spec = site.openApiSpecs.find((entry) => fs.existsSync(path.resolve(process.cwd(), entry)));
  if (!spec) {
    throw new Error(
      `No OpenAPI document at ${site.openApiSpecs.join(' or ')} (relative to apps/docs).\n` +
        'Copy apps/api/openapi.yaml to apps/docs/openapi/waves.yaml, or set WAVES_OPENAPI_SPEC.',
    );
  }
  const sourcePath = path.resolve(process.cwd(), spec);
  const preparedPath = path.resolve(process.cwd(), PREPARED_DIR, PREPARED_FILE);

  const source = fs.readFileSync(sourcePath, 'utf8');
  const rewritten = withServerUrl(source, spec, site.apiUrl);

  fs.mkdirSync(path.dirname(preparedPath), { recursive: true });
  fs.writeFileSync(preparedPath, rewritten, 'utf8');

  return `${PREPARED_DIR}/${PREPARED_FILE}`;
}
