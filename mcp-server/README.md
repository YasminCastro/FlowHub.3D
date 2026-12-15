# FlowHub MCP (somente leitura)

Servidor MCP local (stdio) que deixa o Claude consultar as impressões do FlowHub 3D para
sugerir posts. **Só lê**: nenhuma ferramenta cria, edita ou apaga, e nunca devolve custo,
margem, notas, falhas, fila ou dados de clientes. Não abre porta nenhuma.

## Ferramentas
| Ferramenta | O que faz |
|---|---|
| `listar_impressoes_recentes(dias=14)` | peça, data, categoria, filamentos (tipo/cor/marca/hex), status, fotos |
| `buscar_impressoes(texto, categoria?)` | busca por nome ou categoria (sem acento/maiúsculas) |
| `detalhes_impressao(id)` | configuração do fatiador, filamentos, itens extras e fotos de uma peça |
| `resumo_periodo(inicio, fim)` | quantidade por categoria e as 10 peças mais impressas (datas `AAAA-MM-DD`) |
| `ver_foto(foto)` | devolve a imagem de uma foto (URL vinda das outras ferramentas, até 5 MB) para o Claude enxergar |

Só impressões **com sucesso** entram. As fotos vêm como URL do backend (`/uploads/prints/...`); `ver_foto` só baixa fotos que existem no banco, nunca um endereço qualquer.

## Como rodar
1. Crie o usuário read-only no Postgres: veja [grant-readonly.sql](grant-readonly.sql).
2. `cd mcp-server && npm install` (Node 24+; roda o `.ts` direto, sem build).
3. Variáveis de ambiente:
   - `DATABASE_URL` — `postgresql://flowhub_mcp:SENHA@HOST:5432/BANCO`
   - `FLOWHUB_USER_EMAIL` — e-mail da sua conta no FlowHub
   - `FLOWHUB_PUBLIC_URL` — endereço do backend, ex. `https://192.168.100.X:3008`
   - para `ver_foto` (o HTTPS do servidor usa a CA interna do Caddy), um destes:
     - `FLOWHUB_CA_CERT` — caminho do certificado raiz do Caddy (o mesmo do EXECUTANDO.md); **recomendado**
     - `FLOWHUB_TLS_INSECURE=1` — aceita qualquer certificado, só para esse endereço da rede local
4. Teste: `npm test` (com as variáveis acima no ambiente).

## Claude Code
```bash
claude mcp add flowhub -e DATABASE_URL="postgresql://flowhub_mcp:SENHA@HOST:5432/BANCO" \
  -e FLOWHUB_USER_EMAIL="voce@email.com" X
  -- node C:/Users/yasmi/Desktop/projects/flowhub.3d/mcp-server/src/index.ts
```

## Claude Desktop (`claude_desktop_config.json`)
```json
{
  "mcpServers": {
    "flowhub": {
      "command": "node",
      "args": ["C:/Users/yasmi/Desktop/projects/flowhub.3d/mcp-server/src/index.ts"],
      "env": {
        "DATABASE_URL": "postgresql://flowhub_mcp:SENHA@HOST:5432/BANCO",
        "FLOWHUB_USER_EMAIL": "voce@email.com",
        "FLOWHUB_PUBLIC_URL": "https://192.168.100.X:3008"
      }
    }
  }
}
```
