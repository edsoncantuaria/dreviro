# Datvik

Migração de banco Microsoft Access (`.mdb` / `.accdb`) para a web: envio do
arquivo, inspeção de cada tabela, campo e tipo do Access com prévia de linhas,
migração e edição dos registros no navegador, com exportação em CSV, JSON ou
SQL a qualquer momento.

![Landing do Datvik](docs/assets/landing-1440.png)
![Folha de migração](docs/assets/folha-1440.png)
![Registros da tabela](docs/assets/crud-1440.png)

## O que faz

- Conta com sessão real (cookie HttpOnly, senha com hash scrypt) e recuperação
  de senha por e-mail via SMTP.
- Empresa com logo (prévia, troca, remoção; validação por magic bytes).
- Importação `.mdb`/`.accdb` (Jet 3 – ACE 17, senha opcional do arquivo),
  lida no servidor com `mdb-reader`.
- Inspeção antes de migrar: tabelas, campos, tipos, contagens, prévia e o
  mapeamento Access → web com avisos (anexo/OLE, GUID, bigint).
- CRUD gerado por tabela: busca, ordenação, paginação e validação por tipo.
- Exportação CSV, JSON e SQL por tabela e da migração inteira, com relatório.
- Planos com limites; cartão em 1–12x ou metade agora e o resto depois, via
  Mercado Pago ou Stripe, webhooks com assinatura verificada. Sem provedor
  configurado, erro claro — nunca recibo falso.
- Interface em pt-BR, EN e ES.

## Rodar local

```sh
npm ci
npm run build
npm start          # http://localhost:8787
```

## Configuração e deploy

Copio `.env.example` para `.env` e preencho `APP_URL`, SMTP e as chaves de
pagamento. Sem SMTP, a recuperação de senha falha com erro visível. Deploy:

```sh
docker compose up -d --build
```

O banco SQLite fica no volume `datvik-data`. Coloco um proxy reverso com
HTTPS na frente e aponto os webhooks para `/api/webhooks/stripe` e
`/api/webhooks/mercadopago`.

## Testes

```sh
npm run check && npm test && npm run test:e2e && npm run screenshots
```

Licença MIT. English: [README.md](README.md) · Español: [README.es.md](README.es.md)
