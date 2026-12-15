// Each language has the same keys. Ship the names once, in English declaration order.
import ts from "typescript";
import { readFile } from "node:fs/promises";
import { join, dirname, basename } from "node:path";

export function messages(source) {
  const file = ts.createSourceFile("locale.ts", source, ts.ScriptTarget.Latest);
  const table = file.statements.find(ts.isVariableStatement)?.declarationList.declarations[0].initializer;
  if (!table || !ts.isObjectLiteralExpression(table)) throw Error("Missing locale table");
  const entries = new Map();
  for (const item of table.properties) {
    if (!ts.isPropertyAssignment(item) || !ts.isIdentifier(item.name) ||
        !ts.isStringLiteral(item.initializer) || entries.has(item.name.text)) throw Error("Invalid locale property: " + item.getText(file));
    entries.set(item.name.text, item.initializer.text);
  }
  return entries;
}

export const localeBuild = {
  name: "locale-tables",
  setup(build) {
    build.onLoad({ filter: /[\\/]src[\\/]locales[\\/][^/]+\.ts$/ }, async ({ path }) => {
      if (basename(path) === "en.ts") return;
      const english = join(dirname(path), "en.ts");
      const [keys, rows] = await Promise.all([english, path].map(async p => messages(await readFile(p, "utf8"))));
      const values = [...keys.keys()].map(key => rows.get(key));
      if (rows.size !== keys.size || values.includes(undefined)) throw Error("Locale keys differ from English: " + path);
      return {
        contents: 'import en from "./en";const values=' + JSON.stringify(values) +
          ';export default Object.fromEntries(Object.keys(en).map((key,i)=>[key,values[i]]))',
        watchFiles: [english],
      };
    });
  },
};
