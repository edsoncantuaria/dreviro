import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const PORT = 18792;
const base = `http://127.0.0.1:${PORT}`;
const dbFile = "/tmp/dreviro-screenshots.db";
const out = "capturas-depois";
rmSync(dbFile, { force: true });
mkdirSync(out, { recursive: true });
mkdirSync(join("docs", "assets"), { recursive: true });

const server = spawn("node", ["--import", "tsx", "server/index.ts"], {
  env: { ...process.env, PORT: String(PORT), DREVIRO_DB: dbFile },
  stdio: "ignore",
});

async function waitHealth() {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) return; } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("server did not start");
}

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=", "base64");
const fixture = join(process.cwd(), "test", "fixtures", "access-sample.accdb");

try {
  await waitHealth();
  const browser = await chromium.launch();
  const shot = (page, name) => page.screenshot({ path: `${out}/${name}.png` });

  for (const [name, width, height] of [["landing-inicial-1440", 1440, 900], ["landing-390", 390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(base);
    await page.waitForTimeout(500);
    await shot(page, name);
    if (width === 1440) {
      await page.getByRole("button", { name: /^Migrar 2 tabelas$/ }).click();
      await page.waitForTimeout(700);
      await page.getByRole("button", { name: "Abrir registros" }).first().waitFor({ timeout: 2000 }).catch(() => undefined);
      await page.locator(".land-demo").screenshot({ path: `${out}/landing-prova-1440.png` });
      await page.screenshot({ path: `${out}/landing-completa-1440.png`, fullPage: true });
    }
    await page.close();
  }

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(base);
  await page.getByRole("button", { name: "Migrar banco Access" }).first().click();
  await page.waitForTimeout(400);
  await shot(page, "cadastro-1440");
  await page.getByLabel("Nome").fill("Distribuidora Central");
  await page.getByLabel("E-mail").fill("capturas@example.com");
  await page.getByLabel("Senha").fill("senha-forte-123");
  await page.getByRole("button", { name: "Criar conta" }).last().click();
  await page.getByLabel("Nome da empresa").fill("Distribuidora Central");
  writeFileSync("/tmp/dreviro-logo.png", PNG);
  await page.locator('input[type="file"]').setInputFiles("/tmp/dreviro-logo.png");
  await shot(page, "onboarding-1440");
  await page.getByRole("button", { name: "Criar empresa" }).last().click();
  await page.getByText("Nenhuma migração ainda").waitFor();
  await shot(page, "sistema-1440");

  await page.getByRole("button", { name: "Enviar arquivo" }).first().click();
  await page.locator('input[type="file"]').setInputFiles(fixture);
  await page.getByRole("button", { name: "Inspecionar arquivo" }).click();
  await page.getByRole("heading", { name: "Table1" }).waitFor();
  await page.waitForTimeout(500);
  await shot(page, "inspecao-mapeamento-1440");
  await page.getByRole("button", { name: /^Migrar \d+ tabelas$/ }).click();
  await page.getByText("Migrada").first().waitFor();
  await page.waitForTimeout(600);
  await shot(page, "migracao-detalhe-1440");

  await page.getByRole("button", { name: "Registros" }).first().click();
  await page.getByRole("button", { name: "Novo registro" }).first().waitFor();
  await page.waitForTimeout(300);
  await shot(page, "registros-1440");
  await page.getByRole("button", { name: "Novo registro" }).first().click();
  await page.waitForTimeout(400);
  await shot(page, "registro-form-1440");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Exportações" }).first().click();
  await page.waitForTimeout(300);
  await shot(page, "exportacoes-1440");
  await page.getByRole("button", { name: "Planos" }).first().click();
  await page.waitForTimeout(300);
  await shot(page, "planos-1440");
  await page.getByRole("button", { name: "Conta" }).first().click();
  await page.waitForTimeout(300);
  await shot(page, "conta-1440");
  await page.getByRole("button", { name: "Recolher menu" }).click();
  await page.waitForTimeout(400);
  await shot(page, "sistema-recolhido-1440");
  await page.getByRole("button", { name: "Sair" }).click();
  await page.getByRole("button", { name: "Entrar" }).first().click();
  await page.waitForTimeout(300);
  await shot(page, "login-1440");
  await page.getByLabel("E-mail").fill("capturas@example.com");
  await page.getByLabel("Senha").fill("senha-forte-123");
  await page.getByRole("button", { name: "Entrar" }).last().click();
  await page.getByRole("heading", { name: "Migrações" }).first().waitFor();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await shot(page, "sistema-390");
  await page.getByRole("button", { name: /^Registros/ }).last().click();
  await page.waitForTimeout(400);
  await shot(page, "registros-390");
  await page.getByRole("button", { name: /^Migrações/ }).last().click();
  await page.getByRole("button", { name: "access-sample.accdb" }).first().click();
  await page.waitForTimeout(400);
  await shot(page, "migracao-lista-tabelas-390");
  await page.locator(".rail-name").first().click();
  await page.waitForTimeout(500);
  await shot(page, "migracao-mapeamento-390");
  await browser.close();

  copyFileSync(`${out}/landing-inicial-1440.png`, "docs/assets/landing-1440.png");
  copyFileSync(`${out}/inspecao-mapeamento-1440.png`, "docs/assets/mapeamento-1440.png");
  copyFileSync(`${out}/registros-1440.png`, "docs/assets/registros-1440.png");
  copyFileSync(`${out}/sistema-390.png`, "docs/assets/sistema-390.png");
  process.stdout.write("screenshots done\n");
} finally {
  server.kill();
}
