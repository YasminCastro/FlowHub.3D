-- Rode uma vez, como administrador do banco do FlowHub (ex.: psql -f grant-readonly.sql).
-- Cria um usuário que só consegue LER as colunas abaixo. Custos (pricePerGram,
-- unitCost), notas, falhas, clientes e a fila ficam de fora: o próprio Postgres
-- recusa a leitura, mesmo que o código do servidor MCP tenha um bug.
-- Troque a senha antes de rodar.
CREATE ROLE flowhub_mcp LOGIN PASSWORD 'TROQUE-ESTA-SENHA';
GRANT CONNECT ON DATABASE "flowhub-dev" TO flowhub_mcp;   -- ajuste o nome do banco
GRANT USAGE ON SCHEMA public TO flowhub_mcp;

GRANT SELECT (id, email)                                          ON "User"                TO flowhub_mcp;
GRANT SELECT (id, name, "userId")                                 ON "Category"            TO flowhub_mcp;
GRANT SELECT (id, name, "modelUrl", "categoryId", "derivedFromId", "userId")
                                                                  ON "PrintItem"           TO flowhub_mcp;
GRANT SELECT (id, "itemId", "printedAt", units, "totalMinutes", "printerName", slicer,
              "layerHeightMm", "infillPercent", "infillPattern", walls, "temperatureC",
              extras, outcome, "isDefault", "createdAt")
                                                                  ON "PrintRecord"         TO flowhub_mcp;
GRANT SELECT (id, "recordId", position, grams, "colorName", type, "brandName", colors)
                                                                  ON "PrintRecordFilament" TO flowhub_mcp;
GRANT SELECT (id, "recordId", position, quantity, name)           ON "PrintRecordExtraItem" TO flowhub_mcp;
GRANT SELECT (id, "recordId", filename, "createdAt")              ON "PrintPhoto"          TO flowhub_mcp;
