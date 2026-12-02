import PDFDocument from "pdfkit";

export interface LicensePdfData {
  numeroControle: string;
  processo: string;
  empreendimento: string;
  tipoLicenca: string;
  responsavelTecnico: string;
  dataEmissao: string;
  validade: string;
}

function formatDate(value: string): string {
  return new Date(`${value}T00:00:00.000Z`).toLocaleDateString("pt-BR", {
    timeZone: "UTC",
  });
}

export function generateLicensePdf(data: LicensePdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({
      size: "A4",
      margin: 56,
      info: {
        Title: `Licença ${data.numeroControle}`,
        Author: "SIGLA",
      },
    });
    const chunks: Buffer[] = [];

    document.on("data", (chunk: Buffer) => chunks.push(chunk));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);

    document
      .font("Helvetica-Bold")
      .fontSize(18)
      .text("LICENÇA AMBIENTAL", { align: "center" })
      .moveDown(0.5)
      .font("Helvetica")
      .fontSize(11)
      .text(`Número de controle: ${data.numeroControle}`, { align: "center" })
      .moveDown(2);

    const fields: Array<[string, string]> = [
      ["Empreendimento", data.empreendimento],
      ["Tipo de licença", data.tipoLicenca],
      ["Processo", data.processo],
      ["Responsável técnico", data.responsavelTecnico],
      ["Data de emissão", formatDate(data.dataEmissao)],
      ["Válida até", formatDate(data.validade)],
    ];

    for (const [label, value] of fields) {
      document
        .font("Helvetica-Bold")
        .text(`${label}:`, { continued: true })
        .font("Helvetica")
        .text(` ${value}`)
        .moveDown(0.7);
    }

    document
      .moveDown(2)
      .fontSize(9)
      .fillColor("#555555")
      .text(
        "Documento gerado eletronicamente pelo SIGLA. Este arquivo não possui assinatura digital.",
        { align: "center" },
      );
    document.end();
  });
}
