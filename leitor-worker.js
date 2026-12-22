// Leitor de PDF e Word. Roda num Worker criado por leitor.html, junto com engine.js, e não tem acesso à página
// (nem à minuta aberta, nem ao armazenamento do navegador) nem à internet. Só devolve texto.
self.onmessage = async e => {
  const { tipo, buf, libs } = e.data, urls = libs.map(s => URL.createObjectURL(new Blob([s], { type: 'text/javascript' })));
  try {
    for (const u of urls.slice(1)) await import(u); // pdf.worker: com ele já carregado, o pdf.js não abre outro Worker
    const lib = await import(urls[0]), dados = new Uint8Array(buf);
    const r = tipo === 'pdf' ? await Engine.pdfToPages(lib, dados, (p, n) => self.postMessage({ p, n })) : await Engine.docxParts(self.JSZip, dados);
    self.postMessage({ r });
  } catch (err) { self.postMessage({ erro: String(err && err.message || err) }); }
};
self.postMessage({ vivo: true });
