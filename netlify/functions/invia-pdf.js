// ============================================================
//  CONFIGURAZIONE  (modifica solo questo blocco)
// ============================================================
// const DESTINATARIO = "reby.mancosu@hotmail.com"; <<------------
const DESTINATARIO = "enricobasciu90@gmail.com";
const OGGETTO_MAIL = "Nuova risposta anonima al questionario (PDF allegato)";
const TESTO_MAIL = "In allegato trovi il PDF con la pagina del questionario compilata.";
const NOME_ALLEGATO = "risposte-questionario.pdf";
// Limite di sicurezza sul PDF in base64 (Netlify accetta ~6 MB per richiesta, JSON incluso)
const MAX_PDF_BASE64 = 5 * 1024 * 1024;

// ============================================================
//  FUNZIONI DI SUPPORTO
// ============================================================

function reply(statusCode, payload) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  };
}

function parseJsonBody(event) {
  const rawBody = event.body || "";
  const decoded = event.isBase64Encoded
    ? Buffer.from(rawBody, "base64").toString("utf8")
    : rawBody;
  return JSON.parse(decoded || "{}");
}

// "%PDF" in base64 = "JVBER"
function looksLikePdf(b64) {
  return typeof b64 === "string" && b64.startsWith("JVBER");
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
    return reply(500, {
      ok: false,
      message: "Manca la chiave RESEND_API_KEY nelle variabili d'ambiente di Netlify."
    });
  }

  try {
    let fields;
    try {
      fields = parseJsonBody(event);
    } catch (_) {
      return reply(400, { ok: false, message: "Richiesta non valida (JSON non leggibile)." });
    }

    const pdfBase64 = fields.pdf_base64;

    // Nessun PDF di riserva: se il PDF della pagina manca o è sbagliato, errore.
    if (!looksLikePdf(pdfBase64)) {
      return reply(400, {
        ok: false,
        message: "PDF mancante o non valido: le risposte non sono state inviate. Riprova."
      });
    }
    if (pdfBase64.length > MAX_PDF_BASE64) {
      return reply(413, {
        ok: false,
        message: "Il PDF è troppo grande per essere inviato. Riprova."
      });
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
      return reply(502, { ok: false, message: "Errore durante l'invio email: " + errTxt });
    }

    return reply(200, { ok: true, message: "Grazie! Le tue risposte sono state inviate." });
  } catch (err) {
    return reply(500, {
      ok: false,
      message: "Errore interno: " + (err && err.message ? err.message : String(err))
    });
  }
};
