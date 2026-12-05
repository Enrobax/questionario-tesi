// ============================================================
//  Invio del questionario
//  1. converte la pagina compilata in PDF (nel browser)
//  2. manda risposte + PDF alla funzione Netlify, che spedisce la mail
//  Se qualcosa non funziona, il form usa il normale invio HTML.
// ============================================================
(function () {
  "use strict";

  var SCALE = 1.5;                    // nitidezza del rendering
  var RENDER_WIDTH = 900;             // larghezza "virtuale" (evita il layout mobile nel PDF)
  var MAX_BASE64 = 5 * 1024 * 1024;   // limite richiesta Netlify (~6 MB) con un po' di margine
  // Tentativi dal più nitido al più leggero: [riduzione, qualità JPEG]
  var ATTEMPTS = [[1, 0.8], [1, 0.6], [0.75, 0.6], [0.75, 0.45], [0.6, 0.4]];

  var form = document.querySelector("form");
  if (!form || !window.fetch) return;

  var submitBtn = form.querySelector('button[type="submit"]');
  var message = document.createElement("p");
  message.setAttribute("role", "status");
  message.style.textAlign = "center";
  message.style.marginTop = "16px";
  var actions = form.querySelector(".actions-bar");
  if (actions) actions.appendChild(message);

  function setMessage(text) { message.textContent = text; }

  // ---------- Raccolta risposte ----------
  function collectData() {
    var data = {};
    new FormData(form).forEach(function (value, key) {
      if (key.charAt(0) === "_") return;
      if (Object.prototype.hasOwnProperty.call(data, key)) {
        if (!Array.isArray(data[key])) data[key] = [data[key]];
        data[key].push(value);
      } else {
        data[key] = value;
      }
    });
    return data;
  }

  // ---------- Pagina compilata -> PDF ----------
  function renderPage(section, liveInputs, liveTextareas) {
    return html2canvas(section, {
      scale: SCALE,
      backgroundColor: "#f6f1e3",
      windowWidth: RENDER_WIDTH,
      useCORS: true,
      logging: false,
      onclone: function (doc) {
        // Nasconde i bottoni
        doc.querySelectorAll(".actions-bar").forEach(function (el) { el.style.display = "none"; });

        // Copia lo stato dei campi nel clone (radio/checkbox spuntati, testi)
        doc.querySelectorAll("input").forEach(function (el, i) {
          var src = liveInputs[i];
          if (!src) return;
          if (src.checked) el.setAttribute("checked", "checked");
          else el.removeAttribute("checked");
        });
        doc.querySelectorAll("textarea").forEach(function (el, i) {
          var src = liveTextareas[i];
          if (!src) return;
          el.value = src.value;
          el.textContent = src.value;
          // Allunga il riquadro così le risposte lunghe non vengono tagliate
          el.style.height = "auto";
          el.style.height = Math.max(el.scrollHeight, el.offsetHeight) + "px";
        });
      }
    });
  }

  function encode(canvas, ratio, quality) {
    var c = canvas;
    if (ratio < 1) {
      c = document.createElement("canvas");
      c.width = Math.round(canvas.width * ratio);
      c.height = Math.round(canvas.height * ratio);
      var ctx = c.getContext("2d");
      ctx.fillStyle = "#f6f1e3";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(canvas, 0, 0, c.width, c.height);
    }
    return c.toDataURL("image/jpeg", quality);
  }

  function buildPdf(canvases, ratio, quality) {
    var jsPDF = window.jspdf.jsPDF;
    var pdf = null;
    canvases.forEach(function (canvas) {
      var w = canvas.width / SCALE;   // dimensioni in px CSS: ogni pagina PDF
      var h = canvas.height / SCALE;  // ha la stessa proporzione della pagina web
      var orientation = h >= w ? "p" : "l";
      if (!pdf) {
        pdf = new jsPDF({ unit: "px", format: [w, h], orientation: orientation, hotfixes: ["px_scaling"] });
      } else {
        pdf.addPage([w, h], orientation);
      }
      pdf.addImage(encode(canvas, ratio, quality), "JPEG", 0, 0, w, h, undefined, "FAST");
    });
    return pdf.output("datauristring").split(",")[1];
  }

  async function makePdfBase64() {
    if (!window.html2canvas || !window.jspdf) throw new Error("librerie PDF non caricate");
    var sections = Array.prototype.slice.call(document.querySelectorAll(".pdf-page"));
    var liveInputs = Array.prototype.slice.call(form.querySelectorAll("input"));
    var liveTextareas = Array.prototype.slice.call(form.querySelectorAll("textarea"));

    var canvases = [];
    for (var i = 0; i < sections.length; i++) {
      setMessage("Preparo il PDF… pagina " + (i + 1) + " di " + sections.length);
      canvases.push(await renderPage(sections[i], liveInputs, liveTextareas));
    }

    for (var a = 0; a < ATTEMPTS.length; a++) {
      var b64 = buildPdf(canvases, ATTEMPTS[a][0], ATTEMPTS[a][1]);
      if (b64.length <= MAX_BASE64) return b64;
    }
    throw new Error("PDF troppo grande");
  }

  // ---------- Invio ----------
  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (submitBtn) submitBtn.disabled = true;

    var data = collectData();

    try {
      data.pdf_base64 = await makePdfBase64();
    } catch (err) {
      // Nessun problema: la funzione allegherà il PDF di riserva con le risposte in testo
      console.warn("PDF della pagina non generato:", err);
    }

    setMessage("Invio in corso…");
    try {
      var res = await fetch(form.action, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify(data)
      });
      var json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.message || "Errore di invio");
      setMessage(json.message || "Grazie! Le tue risposte sono state inviate.");
      form.reset();
    } catch (err) {
      setMessage("Non è stato possibile inviare: " + err.message);
      if (submitBtn) submitBtn.disabled = false;
    }
  });
})();
