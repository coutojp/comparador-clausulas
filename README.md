# Comparador de cláusulas

Ferramenta para comparar a minuta de uma escritura de emissão de debêntures em negociação com escrituras-precedente públicas (concessões rodoviárias).

- Abra a minuta (PDF com texto, DOCX ou texto colado). Ao clicar numa cláusula, a coluna da direita mostra como o mesmo tema foi redigido em cada precedente, com cláusula e página, e pode destacar as diferenças.
- Quem decide se há cláusula equivalente é a semelhança do texto. O tema só ajuda a ordenar os resultados e nunca descarta um equivalente. A comparação usa só o texto da cláusula clicada, sem as subcláusulas e os itens abaixo dela.
- A busca na minuta destaca cada ocorrência da palavra, com botões "Anterior" e "Próxima" (ou Shift+Enter e Enter).

## Sigilo

- A minuta é lida no próprio navegador e comparada só com a base pública. Não é enviada a nenhum servidor e não é gravada (nem armazenamento local, nem IndexedDB, nem cache). Fica só na memória da aba e some ao fechá-la ou ao clicar em “Apagar agora”.
- A página tem uma política de segurança de conteúdo (`Content-Security-Policy`) que proíbe o navegador de se comunicar com qualquer outro site: scripts, fontes e a base vêm só deste endereço. Mesmo que algum código tentasse enviar o conteúdo para fora, o navegador bloquearia.
- Os programas de terceiros que abrem PDF (pdf.js) e Word (JSZip) não rodam na página. Eles rodam em um compartimento isolado (`leitor.html`, num iframe com `sandbox`, mais um Worker por arquivo), que não enxerga a página nem o armazenamento do navegador e não pode se conectar a nenhum endereço, nem a este. Só o texto extraído volta para a página, e o Worker é encerrado ao fim da leitura ou em “Apagar agora”. Antes do uso, cada biblioteca é conferida por hash.
- O único dado gravado no navegador são as preferências de exibição (destacar diferenças, quantas correspondências mostrar e quais operações públicas ocultar).
- Para conferir que nada é enviado: abra a página e uma minuta, desligue a internet e continue usando. Abrir outros arquivos e comparar segue funcionando.
- A base de precedentes (`precedentes.json`) contém apenas escrituras públicas: Way 262, Way 112, Noroeste Paulista (com 1º Aditamento), EcoRioMinas (com 1º Aditamento) e EPR Iguaçu.
- Precedente com aditamento é um só documento: as cláusulas alteradas aparecem na redação vigente, no lugar das originais, e as incluídas entram na ordem numérica. A página indica qual aditamento deu a redação e permite ver a original.

Arquivos: `index.html` (página), `app.js` (lógica da página), `leitor.html` e `leitor-worker.js` (leitor isolado de PDF e Word), `engine.js` (separação por cláusula, classificação por tema, busca e diferenças), `lib/` (pdf.js 6.5.438, versão legacy, Apache-2.0, JSZip 3.10.1, MIT), `fonts/` (Inter e Spectral, SIL OFL 1.1).

Melhorias futuras: inclusão permanente de novos precedentes na base e análise das redações por IA (que exigiria enviar texto para fora e, portanto, nova avaliação de sigilo).

## Ao atualizar

- Mudou algum arquivo do site: troque o `?v=` em `index.html` e a constante `V` em `app.js`.
- Mudou uma biblioteca em `lib/`: atualize o hash em `LIBS`, no `app.js`. Para calcular: `openssl dgst -sha384 -binary ARQUIVO | openssl base64 -A`.
- Mudou o script de `leitor.html`: atualize o `sha256` na política do próprio arquivo.
