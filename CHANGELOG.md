# Changelog

## 1.1.0 — 2026-12-21

- Produto renomeado para Dreviro (antes Datvik); identificadores antigos
  (`DATVIK_DB`, `data/datvik.db`, cookie `datvik_session`) seguem lidos.
- Migração parcial e retomada sem duplicar, reexecução com arquivo corrigido,
  cancelamento e exclusão preservando cobranças e recibos.
- Relatório e recibo baixáveis, cobrança do saldo restante, webhooks
  idempotentes, exportação completa da conta.
- Interface nova (bancada de conversão) com controles próprios, sidebar
  colapsável, pt-BR/en/es e landing com prova de interface real.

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
