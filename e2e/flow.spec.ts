import { test, expect } from "@playwright/test";
import { writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";

const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64",
);
const fixture = join(process.cwd(), "test", "fixtures", "access-sample.accdb");
const logoPath = join(process.cwd(), "e2e", "logo-fixture.png");
const email = `e2e-${Date.now()}@example.com`;

test.beforeAll(() => writeFileSync(logoPath, PNG_1PX));
test.afterAll(() => rmSync(logoPath, { force: true }));

test("full flow: register, workspace with logo, import, inspect, migrate, CRUD, export, report", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Banco do Access, direto no navegador/ })).toBeVisible();
  await page.getByRole("button", { name: "Migrar Access" }).first().click();
  await page.getByLabel("Nome").fill("Empresa Teste");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("senha-forte-123");
  await page.getByRole("button", { name: "Criar conta" }).last().click();

  // workspace with logo
  await expect(page.getByRole("heading", { name: "Criar empresa" })).toBeVisible();
  await page.getByLabel("Nome da empresa").fill("Distribuidora Central");
  await page.locator('input[type="file"]').setInputFiles(logoPath);
  await expect(page.locator(".logo-preview")).toBeVisible();
  await page.getByRole("button", { name: "Criar empresa" }).click();
  await expect(page.getByText("Folha ainda vazia")).toBeVisible();

  // import + inspect
  await page.getByRole("button", { name: "Importar banco Access" }).first().click();
  await page.locator('input[type="file"]').setInputFiles(fixture);
  await page.getByRole("button", { name: "Inspecionar arquivo" }).click();
  await page.getByRole("button", { name: /Table1/ }).first().click();
  await expect(page.getByText("currency").first()).toBeVisible();
  await expect(page.getByText("boolean").first()).toBeVisible();

  // migrate -> report, toast acionavel leva a folha e volta
  await page.getByRole("button", { name: "Migrar para a web" }).click();
  await expect(page.getByRole("heading", { name: "Relatório da migração" })).toBeVisible();
  await expect(page.getByText("Migrado: access-sample.accdb")).toBeVisible();
  await page.getByRole("button", { name: "Ver folha" }).click();
  await expect(page.getByRole("heading", { name: "Folha de migração" })).toBeVisible();
  await page.getByRole("button", { name: "Relatório" }).first().click();
  await expect(page.getByRole("heading", { name: "Relatório da migração" })).toBeVisible();
  await expect(page.getByText("access-sample.accdb").first()).toBeVisible();

  // exports of the whole migration
  for (const fmt of ["CSV", "JSON", "SQL"]) {
    await page.getByRole("button", { name: "Exportar migração inteira" }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("menuitem", { name: `Exportar ${fmt}` }).click(),
    ]);
    expect(download.suggestedFilename()).toContain(fmt.toLowerCase());
  }

  // open Table1 from the report next-step CTA and do CRUD
  await page.getByRole("button", { name: /Table1/ }).first().click();
  await expect(page.getByRole("heading", { name: "Table1" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "abcdefg" })).toBeVisible();

  await page.getByRole("button", { name: "+ Novo registro" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("label.field").first().locator("input").fill("novo-cliente");
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("cell", { name: "novo-cliente" })).toBeVisible();

  // search
  await page.getByPlaceholder("Buscar nos registros").fill("novo-cliente");
  await expect(page.getByRole("cell", { name: "abcdefg" })).toHaveCount(0);
  await page.getByPlaceholder("Buscar nos registros").fill("");

  // sort by column A
  await page.getByRole("button", { name: /^A/ }).first().click();

  // edit the new record
  await page.getByPlaceholder("Buscar nos registros").fill("novo-cliente");
  await page.getByRole("button", { name: /^Ações / }).first().click();
  await page.getByRole("menuitem", { name: "Editar" }).click();
  const editDialog = page.getByRole("dialog");
  await editDialog.locator("label.field").first().locator("input").fill("cliente-editado");
  await editDialog.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByPlaceholder("Buscar nos registros").fill("cliente-editado");
  await expect(page.getByRole("cell", { name: "cliente-editado" })).toBeVisible();

  // table exports
  for (const label of ["Exportar CSV", "Exportar JSON", "Exportar SQL"]) {
    await page.getByRole("button", { name: "Exportar", exact: true }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("menuitem", { name: label }).click(),
    ]);
    expect(download.suggestedFilename()).toContain("Table1");
  }

  // delete with own modal
  await page.getByRole("button", { name: /^Ações / }).first().click();
  await page.getByRole("menuitem", { name: "Excluir" }).click();
  await expect(page.getByRole("heading", { name: "Excluir este registro?" })).toBeVisible();
  await page.getByRole("button", { name: "Sim, excluir" }).click();
  await expect(page.getByRole("cell", { name: "cliente-editado" })).toHaveCount(0);
});

test("no horizontal overflow at 390 and 1440", async ({ page }) => {
  for (const width of [390, 768, 1366, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `width ${width}`).toBeLessThanOrEqual(0);
  }
});

test("billing without provider fails clearly, never fakes a receipt", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Migrar Access" }).first().click();
  await page.getByLabel("Nome").fill("Cobrança Teste");
  await page.getByLabel("E-mail").fill(`billing-${Date.now()}@example.com`);
  await page.getByLabel("Senha").fill("senha-forte-123");
  await page.getByRole("button", { name: "Criar conta" }).last().click();
  await page.getByLabel("Nome da empresa").fill("Cobrança Teste");
  await page.getByRole("button", { name: "Criar empresa" }).click();
  await expect(page.getByText("Folha ainda vazia")).toBeVisible();
  await page.getByRole("button", { name: "Planos" }).first().click();
  await expect(page.getByText("R$ 49,00").first()).toBeVisible();
  await page.getByRole("button", { name: "Ir para o pagamento" }).click();
  await expect(page.getByText(/ainda não está configurado/)).toBeVisible();
});
