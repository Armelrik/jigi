import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { recapText } from "@/domain/daily";
import { fileSize } from "@/domain/files";
import { translate, translateMessage } from "@/lib/i18n/core";
import { EN } from "@/lib/i18n/en";

/** Tous les textes que le code demande à traduire : t("…"), t`…`, titres de page et erreurs de l'API. */
function keys() {
  const out = new Set<string>();
  for (const f of execSync("find src mobile/app mobile/src -name '*.ts' -o -name '*.tsx' | grep -vE 'generated|node_modules'").toString().trim().split("\n")) {
    const sf = ts.createSourceFile(f, readFileSync(f, "utf8"), ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const add = (n?: ts.Node): void => {
      if (!n) return;
      if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) { if (/\p{L}/u.test(n.text)) out.add(n.text); }
      else if (ts.isTemplateExpression(n)) out.add(n.templateSpans.reduce((a, s, i) => `${a}{${i}}${s.literal.text}`, n.head.text));
      else if (ts.isConditionalExpression(n)) { add(n.whenTrue); add(n.whenFalse); }
    };
    const visit = (n: ts.Node): void => {
      if (ts.isTaggedTemplateExpression(n) && /(^|\.)t$/.test(n.tag.getText())) add(n.template);
      if (ts.isCallExpression(n) || ts.isNewExpression(n)) {
        const name = n.expression.getText(), a = n.arguments ?? [];
        if (/^(\w+\.)?(t|pageTitle)$/.test(name) || name === "forbidden") add(a[0]);
        if (name === "notFound" && a[0]) add(a[0]);
        if (name === "ApiError") add(a[2]);
        if (name === "RequestError" && f.startsWith("mobile")) add(a[1]);
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return [...out];
}
describe("anglais", () => {
  it("a une traduction pour chaque texte de l'interface et chaque erreur", () => { const all = keys(); expect(all.length).toBeGreaterThan(550); expect(all.filter((k) => !(k in EN))).toEqual([]); });
  it("reprend toutes les valeurs insérées et la ponctuation finale", () => {
    const vars = (s: string) => [...new Set(s.match(/\{\d\}/g))].sort().join();
    expect(Object.entries(EN).filter(([k, v]) => vars(v).length > vars(k).length || !v.trim() || (vars(k) !== vars(v) && !/\{\d\}s? |\{2\}/.test(k)))).toEqual([]);
  });
  it("insère les valeurs telles quelles", () => {
    const name = "$& {1} « x »"; const t = (s: TemplateStringsArray, ...a: unknown[]) => translate(EN, s, a);
    expect(t`Retirer ${name}`).toBe(`Remove ${name}`); expect(translate(undefined, "Retirer {0}", ["Awa"])).toBe("Retirer Awa"); expect(translate(EN, "constructor", [])).toBe("constructor");
  });
  it("traduit les erreurs composées par le serveur", () => {
    expect(translateMessage(EN, "Fichier introuvable.")).toBe("File not found."); expect(translateMessage(EN, "Votre offre est limitée à 5 membres.")).toBe("Your plan is limited to 5 members.");
    expect(translateMessage(EN, "Texte inconnu.")).toBe("Texte inconnu."); expect(translateMessage(undefined, "Fichier introuvable.")).toBe("Fichier introuvable.");
  });
  it("adapte tailles et récapitulatif", () => {
    expect([fileSize(1500, "en"), fileSize(1500), fileSize(12, "en")]).toEqual(["1.5 KB", "1,5 Ko", "12 B"]);
    expect(recapText("D", ["Q"], [{ name: "A", absent: true, answers: [] }], ["B"], (s) => translate(EN, s, []))).toBe("D\n\nAway: A\n\nNo answer from: B");
  });
});
