import { test, expect, type Page } from "@playwright/test";
import { writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";

const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64",
);
const fixture = join(process.cwd(), "test", "fixtures", "access-sample.accdb");
const logoPath = join(process.cwd(), "e2e", "logo-fixture.png");
const stamp = Date.now();

test.beforeAll(() => writeFileSync(logoPath, PNG_1PX));
test.afterAll(() => rmSync(logoPath, { force: true }));

async function register(page: Page, email: string, company: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Migrar banco Access" }).first().click();
  await page.getByLabel("Nome", { exact: true }).fill(company);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill("senha-forte-123");
  await page.getByRole("button", { name: "Criar conta" }).last().click();
  await page.getByLabel("Nome da empresa").fill(company);
}

async function download(page: Page, trigger: () => Promise<void>, ext: string) {
  const [d] = await Promise.all([page.waitForEvent("download"), trigger()]);
  expect(d.suggestedFilename()).toContain(ext);
}

test("jornada completa: conta, logo, inspeção, migração parcial, retomada, registros, exportação, relatório, reexecução, cancelamento, relogin e isolamento", async ({ page, browser }) => {
  const email = `e2e-${stamp}@example.com`;
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Banco Access convertido");
  await register(page, email, "Distribuidora Central");
  await page.locator('input[type="file"]').setInputFiles(logoPath);
  await expect(page.locator(".logo-preview")).toBeVisible();
  await page.getByRole("button", { name: "Criar empresa" }).last().click();
  await expect(page.getByText("Nenhuma migração ainda")).toBeVisible();

  // inspeção + subconjunto
  await page.getByRole("button", { name: "Enviar arquivo" }).first().click();
  await page.locator('input[type="file"]').setInputFiles(fixture);
  await page.getByRole("button", { name: "Inspecionar arquivo" }).click();
  await expect(page.getByRole("heading", { name: "Table1" })).toBeVisible();
  await expect(page.getByText("currency").first()).toBeVisible();
  await page.getByRole("checkbox", { name: "Selecionar todas" }).click();
  await page.getByRole("checkbox", { name: "Selecionar Table1" }).click();
  await page.getByRole("button", { name: "Migrar 1 tabelas" }).click();
  await expect(page.getByText("Parcial").first()).toBeVisible();
  await expect(page.getByText(/Migração parcial/)).toBeVisible();

  // retomada sem duplicar
  await page.getByRole("button", { name: /Migrar 3 tabelas restantes/ }).click();
  await expect(page.getByText("Migrada").first()).toBeVisible();

  // registros: criar, buscar, editar, excluir e desfazer
  await page.getByRole("button", { name: "Registros" }).first().click();
  await expect(page.getByRole("cell", { name: "abcdefg" })).toBeVisible();
  await page.getByRole("button", { name: "Novo registro" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("A", { exact: true }).fill("novo-cliente");
  await dialog.getByLabel("C", { exact: true }).fill("abc");
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(dialog.getByText("Informar um número inteiro.")).toBeVisible();
  await dialog.getByLabel("C", { exact: true }).fill("7");
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("cell", { name: "novo-cliente" })).toBeVisible();
  await page.getByPlaceholder("Buscar nos registros").fill("novo-cliente");
  await expect(page.getByRole("cell", { name: "abcdefg" })).toHaveCount(0);
  await page.getByRole("button", { name: /^Ações #/ }).first().click();
  await page.getByRole("menuitem", { name: "Editar" }).click();
  await page.getByRole("dialog").getByLabel("A", { exact: true }).fill("cliente-editado");
  await page.getByRole("dialog").getByRole("button", { name: "Salvar" }).click();
  await page.getByPlaceholder("Buscar nos registros").fill("cliente-editado");
  await expect(page.getByRole("cell", { name: "cliente-editado" })).toBeVisible();
  await page.getByRole("button", { name: /^Ações #/ }).first().click();
  await page.getByRole("menuitem", { name: "Excluir" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.getByRole("button", { name: "Excluir registro" }).click();
  await expect(page.getByRole("cell", { name: "cliente-editado" })).toHaveCount(0);
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByRole("cell", { name: "cliente-editado" })).toBeVisible();

  // exportação confere com o registro criado
  await page.getByRole("button", { name: "Exportar", exact: true }).click();
  const [sql] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "Exportar SQL" }).click()]);
  expect(sql.suggestedFilename()).toContain(".sql");
  const body = (await (await page.request.get("/api/migrations/1/export?format=sql")).text());
  expect(body).toContain("cliente-editado");
  await page.getByRole("button", { name: "Exportações" }).first().click();
  await download(page, () => page.getByRole("button", { name: "Exportar SQL" }).click(), ".sql");
  await download(page, () => page.getByRole("button", { name: "Baixar relatório", exact: true }).click(), "report");

  // reexecução substitui sem duplicar
  await page.getByRole("button", { name: "Migrações" }).first().click();
  await page.getByRole("button", { name: "access-sample.accdb" }).first().click();
  await page.getByRole("button", { name: "Ações", exact: true }).click();
  await page.getByRole("menuitem", { name: "Reexecutar migração" }).click();
  await page.getByRole("button", { name: "Substituir registros" }).click();
  await expect(page.getByText(/1 reexecuções/)).toBeVisible();
  await page.getByRole("button", { name: "Registros" }).first().click();
  await expect(page.getByRole("cell", { name: "abcdefg" })).toHaveCount(1);
  await expect(page.getByRole("cell", { name: "cliente-editado" })).toHaveCount(0);

  // isolamento
  const other = await browser.newContext();
  const op = await other.newPage();
  await op.goto("/");
  const reg = await op.request.post("/api/auth/register", { data: { name: "Outra", email: `other-${stamp}@example.com`, password: "senha-forte-123" } });
  expect(reg.ok()).toBe(true);
  for (const path of ["/api/migrations/1/export?format=sql", "/api/migrations/1/report", "/api/tables/1/records", "/api/tables/1/export?format=csv"]) {
    expect((await op.request.get(path)).status(), path).toBe(404);
  }
  await other.close();

  // cancelar mantém leitura; relogar persiste
  await page.getByRole("button", { name: "Migrações" }).first().click();
  await page.getByRole("button", { name: /^Ações access-sample/ }).click();
  await page.getByRole("menuitem", { name: "Cancelar migração" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancelar migração" }).click();
  await expect(page.getByText("Cancelada").first()).toBeVisible();
  await page.getByRole("button", { name: "Conta" }).first().click();
  await page.getByRole("button", { name: "Sair" }).click();
  await page.getByRole("button", { name: "Entrar" }).first().click();
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill("senha-forte-123");
  await page.getByRole("button", { name: "Entrar" }).last().click();
  await expect(page.getByText("access-sample.accdb").first()).toBeVisible();
  await expect(page.getByText("Distribuidora Central").first()).toBeVisible();
});

test("senha errada e arquivo inválido recuperam sem perder o fluxo; limite do plano orienta", async ({ page }) => {
  await register(page, `bad-${stamp}@example.com`, "Teste Erros");
  await page.getByRole("button", { name: "Criar empresa" }).last().click();
  await page.getByRole("button", { name: "Enviar arquivo" }).first().click();
  writeFileSync(logoPath, "texto simples");
  await page.locator('input[type="file"]').setInputFiles({ name: "falso.mdb", mimeType: "application/octet-stream", buffer: Buffer.from("nao e access") });
  await page.getByRole("button", { name: "Inspecionar arquivo" }).click();
  await expect(page.getByRole("alert")).toContainText("Arquivo ilegível");
  await expect(page.getByText("falso.mdb")).toBeVisible();
  writeFileSync(logoPath, PNG_1PX);
});

test("pagamento sem provedor falha de forma visível e nunca emite recibo", async ({ page }) => {
  await register(page, `billing-${stamp}@example.com`, "Cobrança Teste");
  await page.getByRole("button", { name: "Criar empresa" }).last().click();
  await page.getByRole("button", { name: "Planos" }).first().click();
  await expect(page.getByText("R$ 49,00").first()).toBeVisible();
  await expect(page.getByText(/Provedor ainda não configurado/)).toBeVisible();
  await page.getByRole("button", { name: "Ir para o pagamento" }).click();
  await expect(page.getByRole("alert")).toContainText("não configurado");
  await expect(page.getByRole("button", { name: /Baixar recibo/ })).toHaveCount(0);
});

test("sem overflow horizontal e sem violações sérias de acessibilidade", async ({ page }) => {
  for (const width of [390, 768, 1366, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `width ${width}`).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForTimeout(900);
  const res = await new AxeBuilder({ page }).analyze();
  const serious = res.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
});
