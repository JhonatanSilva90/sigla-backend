import { describe, expect, it } from "vitest";
import { generateLicensePdf } from "./license.pdf";

describe("generateLicensePdf", () => {
  it("creates a PDF document with the issued license data", async () => {
    const pdf = await generateLicensePdf({
      numeroControle: "SIGLA-LIC-2026-ABCDEF012345",
      processo: "SIGLA-2026-AB12CD34",
      empreendimento: "Atividade de teste",
      tipoLicenca: "Licença Prévia",
      responsavelTecnico: "Ana Teipal",
      dataEmissao: "2026-12-10",
      validade: "2028-12-10",
    });

    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.byteLength).toBeGreaterThan(500);
  });
});
