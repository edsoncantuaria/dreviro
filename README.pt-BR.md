# Dreviro

Migração de banco Microsoft Access (`.mdb` / `.accdb`) para a web: envio do
arquivo, inspeção de cada tabela, campo e tipo do Access com prévia de linhas,
migração completa ou de parte das tabelas, edição dos registros no navegador e
exportação em CSV, JSON ou SQL a qualquer momento.

![Landing do Dreviro](docs/assets/landing-1440.png)
![Mapeamento Access para web](docs/assets/mapeamento-1440.png)
![Registros da tabela](docs/assets/registros-1440.png)
![Celular](docs/assets/sistema-390.png)

## O que faz

- Conta com sessão real (cookie HttpOnly, `Secure` sob HTTPS, senha com hash
  scrypt) e recuperação de senha por e-mail via SMTP.
- Empresa com logo (prévia, troca, remoção; validação por magic bytes).
- Importação `.mdb`/`.accdb` (Jet 3 – ACE 17, senha opcional do arquivo),
  lida no servidor com `mdb-reader`.
- Inspeção antes de migrar: tabelas, campos, tipos, contagens, prévia e o
  mapeamento Access → web com avisos (anexo/OLE, GUID, bigint).
- Migração parcial: migra um subconjunto de tabelas agora e o restante depois,
  na mesma migração, sem duplicar tabela já migrada.
- Reexecução com arquivo corrigido (substitui, nunca duplica linhas),
  cancelamento de migração pendente e exclusão de migração concluída. Cobranças
  pagas e recibos são preservados.
- CRUD gerado por tabela: lista densa, busca, ordenação, paginação,
  criar/editar/excluir (com desfazer) e validação por tipo.
- Exportação CSV, JSON e SQL (`CREATE TABLE` + `INSERT`) por tabela ou da
  migração inteira, relatório de migração baixável e exportação completa da conta.
- Planos com limites de arquivo/tabela/migração; checkout no cartão em 1–12x
  ou metade agora e o resto depois, via Mercado Pago ou Stripe, com webhooks
  assinados e idempotentes e recibo baixável do valor pago. Sem provedor
  configurado, erro claro, nunca recibo falso.
- Interface em português (pt-BR), inglês e espanhol.

## Stack

React + Vite + TypeScript, Hono no Node 24, `node:sqlite`, Encode Sans e
Inconsolata (embutidas, sem CDN), ícones lucide, flag-icons.

## Rodar localmente

```sh
npm ci
npm run build
npm start          # http://localhost:8787
```

Desenvolvimento: `npm run dev` (Vite em 5173, com proxy de `/api` para 8787;
rodar `npx tsx server/index.ts` em outro terminal).

## Configuração

Copiar `.env.example` para `.env` e preencher o que for usado. Nenhum segredo
fica no repositório.

| Variável | Uso |
| --- | --- |
| `PORT` | Porta HTTP (padrão 8787) |
| `DREVIRO_DB` | Caminho do SQLite (padrão `data/dreviro.db`) |
| `APP_URL` | URL pública, usada em links de e-mail e retornos de pagamento |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | E-mail de recuperação de senha. Sem SMTP, a recuperação falha com erro visível. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Checkout e webhook Stripe (`POST /api/webhooks/stripe`) |
| `MERCADO_PAGO_ACCESS_TOKEN`, `MERCADO_PAGO_WEBHOOK_SECRET` | Checkout e webhook Mercado Pago (`POST /api/webhooks/mercadopago`) |
| `WEBHOOK_OUT_URL`, `WEBHOOK_OUT_SECRET` | Evento de saída opcional ao concluir migração (assinatura HMAC-SHA256, cabeçalho `Idempotency-Key`) |

## Produção (Docker / VPS)

```sh
cp .env.example .env   # preencher APP_URL, SMTP e chaves de pagamento
docker compose up -d --build
```

O SQLite fica no volume `dreviro-data`. Usar proxy reverso com HTTPS e apontar
os webhooks dos provedores para `https://seu-dominio/api/webhooks/stripe` e
`https://seu-dominio/api/webhooks/mercadopago`.

Instalações antigas continuam funcionando: `DATVIK_DB`, o arquivo
`data/datvik.db` e o cookie `datvik_session` ainda são lidos como alternativa.

## Testes

```sh
npm run check       # typecheck + lint
npm test            # testes unitários Vitest (incl. leitura do .accdb de exemplo)
npm run test:e2e    # fluxo completo Playwright
npm run screenshots # capturas em 390/768/1366/1440
```

O banco de exemplo em `test/fixtures/access-sample.accdb` vem da suíte do
`mdb-reader` (MIT) e serve como exemplo baixável no app, rotulado como exemplo.

## Licença

MIT — ver [LICENSE](LICENSE). English: [README.md](README.md) ·
Español: [README.es.md](README.es.md)
