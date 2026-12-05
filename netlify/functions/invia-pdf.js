const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");

// ============================================================
//  CONFIGURAZIONE  (modifica solo questo blocco)
// ============================================================
// const DESTINATARIO = "reby.mancosu@hotmail.com"; <<------------
const DESTINATARIO = "enricobasciu90@gmail.com";
const OGGETTO_MAIL = "Nuova risposta anonima al questionario (PDF allegato)";
const TESTO_MAIL = "In allegato trovi il PDF con la pagina del questionario compilata.";
const NOME_ALLEGATO = "risposte-questionario.pdf";
// Limite di sicurezza sul PDF ricevuto dal browser (Netlify accetta ~6 MB per richiesta)
const MAX_PDF_BASE64 = 5.5 * 1024 * 1024;

// ============================================================
//  FUNZIONI DI SUPPORTO
// ============================================================

function cleanText(val) {
  if (val === undefined || val === null) return "";
  if (Array.isArray(val)) return val.map(v => String(v)).join(", ");
  return String(val).trim();
}

function wrapLines(text, font, fontSize, maxWidth) {
  const paragraphs = cleanText(text).split(/\r?\n/);
  const out = [];
  for (const p of paragraphs) {
    if (!p) {
      out.push("");
      continue;
    }
    const words = p.split(/\s+/);
    let line = "";
    for (const w of words) {
      const test = line ? line + " " + w : w;
      const width = font.widthOfTextAtSize(test, fontSize);
      if (width <= maxWidth) {
        line = test;
      } else {
        if (line) out.push(line);
        line = w;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

function parseFormBody(event) {
  const rawBody = event.body || "";
  const decoded = event.isBase64Encoded
    ? Buffer.from(rawBody, "base64").toString("utf8")
    : rawBody;

  const contentType = (event.headers["content-type"] || event.headers["Content-Type"] || "").toLowerCase();
  const data = {};

  if (contentType.includes("application/json")) {
    const parsed = JSON.parse(decoded || "{}");
    for (const [k, v] of Object.entries(parsed)) {
      data[k] = v;
    }
    return data;
  }

  const params = new URLSearchParams(decoded);
  for (const [key, value] of params.entries()) {
    if (key.startsWith("_")) continue;
    if (Object.prototype.hasOwnProperty.call(data, key)) {
      if (!Array.isArray(data[key])) data[key] = [data[key]];
      data[key].push(value);
    } else {
      data[key] = value;
    }
  }
  return data;
}

// Controlla che il PDF arrivato dal browser sia plausibile ("%PDF" in base64 = "JVBER")
function validClientPdf(b64) {
  return typeof b64 === "string" && b64.startsWith("JVBER") && b64.length <= MAX_PDF_BASE64;
}

// ============================================================
//  PDF DI RISERVA (testo), usato se il browser non manda il PDF della pagina
// ============================================================
async function buildPdfBytes(fields) {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 48;
  const maxWidth = pageWidth - margin * 2;

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const ink = rgb(0.44, 0.41, 0.31);
  const paper = rgb(0.96, 0.94, 0.89);

  const paintBg = (p) => {
    p.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: paper });
  };

  paintBg(page);

  const ensureSpace = (needed) => {
    if (y - needed < margin) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      paintBg(page);
      y = pageHeight - margin;
    }
  };

  page.drawText("QUESTIONARIO — RISPOSTE ANONIME", {
    x: margin,
    y,
    size: 16,
    font: fontBold,
    color: ink
  });
  y -= 20;

  page.drawText("Generato automaticamente all'invio del modulo", {
    x: margin,
    y,
    size: 10,
    font: fontRegular,
    color: ink
  });
  y -= 26;

  const entries = [
    ["Fascia d'eta'", fields.eta],
    ["Genere", fields.genere],
    ["1. Cosa provi quando entri in questa struttura?", fields.s1],
    ["2. Ambiente in cui ti senti particolarmente a tuo agio e perche'", fields.s2],
    ["3. Spazio in cui fai fatica a sentirti a tuo agio e perche'", fields.s3],
    ["4. Spazi aperti e luminosi o raccolti e tranquilli?", fields.s4],
    ["5. Quanto ti senti a tuo agio negli ambienti di questo centro?", fields.s5],
    ["6. Illuminazione preferita", fields.s6],
    ["7. Tipo di ambiente in cui ti senti maggiormente a tuo agio", fields.s7],
    ["8. Tempo in spazi all'aperto (giardino o cortile)", fields.s8],
    ["Attivita' 1. Spazi per stare tranquill* da sol*", fields.a1],
    ["Attivita' 2. Piu' spazi da condividere con gli altri", fields.a2],
    ["Attivita' 3. Caratteristiche che fanno sentire accolto/a e rispettato/a", fields["a3[]"] || fields.a3],
    ["Attivita' 3 - Altro", fields.a3_altro],
    ["Attivita' 4. Cosa cambieresti negli spazi del centro", fields["a4[]"] || fields.a4],
    ["Attivita' 4 - Altro", fields.a4_altro],
    ["Attivita' 5. Attivita' da svolgere all'interno", fields.a5],
    ["Attivita' 6. Cosa vorresti trovare in piu' negli spazi interni", fields["a6[]"] || fields.a6],
    ["Attivita' 6 - Altro", fields.a6_altro],
    ["Attivita' 7. Partecipazione ad attivita' all'aperto", fields.a7],
    ["Attivita' 8. Attivita' nel giardino della struttura", fields.a8],
    ["Mappa - Note Piano Terra", fields.note_piano_terra],
    ["Mappa - Note Primo Piano Area A", fields.note_primo_piano_a],
    ["Mappa - Note Primo Piano Area B", fields.note_primo_piano_b],
    ["Mappa - Note Secondo Piano Area A", fields.note_secondo_piano_a],
    ["Mappa - Note Secondo Piano Area B", fields.note_secondo_piano_b],
    ["Moodboard scelte", fields["moodboard[]"] || fields.moodboard],
    ["Progetta il tuo spazio ideale", fields.spazio_ideale]
  ];

  for (const [label, rawVal] of entries) {
    const val = cleanText(rawVal) || "—";
    const labelLines = wrapLines(label, fontBold, 10.5, maxWidth);
    const valLines = wrapLines(val, fontRegular, 10.5, maxWidth);
    const needed = (labelLines.length + valLines.length) * 14 + 10;

    ensureSpace(needed);

    for (const l of labelLines) {
      page.drawText(l, { x: margin, y, size: 10.5, font: fontBold, color: ink });
      y -= 14;
    }
    for (const vLine of valLines) {
      page.drawText(vLine, { x: margin, y, size: 10.5, font: fontRegular, color: ink });
      y -= 14;
    }
    y -= 8;
  }

  return await pdfDoc.save();
}

// ============================================================
//  HANDLER NETLIFY
// ============================================================
exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  const apiKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.FROM_EMAIL || "Questionario <onboarding@resend.dev>";

  if (!apiKey) {
    return {
      statusCode: 500,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ok: false,
        message: "Manca la chiave RESEND_API_KEY nelle variabili d'ambiente di Netlify."
      })
    };
  }

  try {
    const fields = parseFormBody(event);

    // 1) PDF della pagina compilata, generato dal browser
    // 2) in mancanza, PDF di riserva con le risposte in forma di testo
    let pdfBase64 = fields.pdf_base64;
    if (!validClientPdf(pdfBase64)) {
      const pdfBytes = await buildPdfBytes(fields);
      pdfBase64 = Buffer.from(pdfBytes).toString("base64");
    }

    const resendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [DESTINATARIO],
        subject: OGGETTO_MAIL,
        text: TESTO_MAIL,
        attachments: [
          {
            filename: NOME_ALLEGATO,
            content: pdfBase64
          }
        ]
      })
    });

    if (!resendRes.ok) {
      const errTxt = await resendRes.text();
      return {
        statusCode: 502,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ok: false,
          message: "Errore durante l'invio email: " + errTxt
        })
      };
    }

    const wantsJson = (event.headers["accept"] || "").includes("application/json");
    if (wantsJson) {
      return {
        statusCode: 200,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ok: true, message: "Grazie! Le tue risposte sono state inviate." })
      };
    }

    return {
      statusCode: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
      body: `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><title>Risposte inviate</title></head><body style="font-family:Georgia,serif;background:#f6f1e3;color:#726a50;text-align:center;padding:60px 20px;"><h1>Grazie per il tuo tempo!</h1><p>Le tue risposte sono state inviate correttamente in formato PDF.</p><p><a href="/" style="color:#5e5741;">Torna al questionario</a></p></body></html>`
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ok: false,
        message: "Errore interno: " + (err && err.message ? err.message : String(err))
      })
    };
  }
};
