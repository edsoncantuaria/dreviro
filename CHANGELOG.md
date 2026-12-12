# Changelog

## 1.0.0 — 2026-12-12

- Migração de bancos Microsoft Access (.mdb/.accdb) para a web: inspeção de
  tabelas, campos e tipos antes de migrar, com prévia de linhas.
- Mapeamento de tipos Access → web com avisos (anexo/OLE, GUID, bigint).
- CRUD gerado por tabela importada, com busca, ordenação, paginação e
  validação por tipo.
- Exportação CSV, JSON e SQL por tabela e da migração inteira.
- Relatório de migração, planos com limites e cobrança 1–12x ou parcial via
  Mercado Pago/Stripe (webhooks com assinatura verificada).
- Conta com sessão real, recuperação de senha por SMTP, empresa com logo.
- Interface em pt-BR, EN e ES.
