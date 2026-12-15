# Comparador de cláusulas

Ferramenta para comparar a minuta de uma escritura de emissão de debêntures em negociação com escrituras-precedente públicas (concessões rodoviárias).

- Abra a minuta (PDF com texto, DOCX ou texto colado). Ao clicar numa cláusula, a coluna da direita mostra como o mesmo tema foi redigido em cada precedente, com cláusula e página, e pode destacar as diferenças.
- A minuta é lida no próprio navegador e não é enviada a nenhum servidor.
- A base de precedentes (`precedentes.json`) contém apenas escrituras públicas: BR 262 MG, Leste MS, Noroeste Paulista (com 1º Aditamento), EcoRioMinas (com 1º Aditamento) e EPR Iguaçu.

Arquivos: `index.html` (página), `engine.js` (separação por cláusula, classificação por tema, busca e diferenças), `lib/` (pdf.js 3.11.174, Apache-2.0, e JSZip 3.10.1, MIT).

Melhorias futuras: inclusão de novos precedentes pelo usuário (exige cuidado com informação sigilosa) e análise das redações por IA.
