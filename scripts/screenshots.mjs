import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const PORT = 18792;
const base = `http://127.0.0.1:${PORT}`;
const dbFile = "/tmp/datvik-screenshots.db";
rmSync(dbFile, { force: true });
mkdirSync("capturas", { recursive: true });
mkdirSync(join("docs", "assets"), { recursive: true });

const server = spawn("node", ["--import", "tsx", "server/index.ts"], {
  env: { ...process.env, PORT: String(PORT), DATVIK_DB: dbFile },
  stdio: "ignore",
});

async function waitHealth() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) return;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("server did not start");
}

const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64",
);

try {
  await waitHealth();
  const browser = await chromium.launch();
  const widths = [390, 768, 1366, 1440];

  for (const width of widths) {
    const page = await browser.newPage({ viewport: { width, height: width < 800 ? 844 : 900 } });
    await page.goto(base);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `capturas/landing-${width}.png` });
    await page.close();
  }

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(base);
  await page.getByRole("button", { name: "Migrar meu Access" }).first().click();
  await page.getByLabel("Meu nome").fill("Distribuidora Central");
  await page.getByLabel("Meu e-mail").fill("capturas@example.com");
  await page.getByLabel("Minha senha").fill("senha-forte-123");
  await page.getByRole("button", { name: "Criar minha conta" }).last().click();
  await page.getByLabel("Nome da minha empresa").fill("Distribuidora Central");
  writeFileSync("/tmp/datvik-logo.png", PNG_1PX);
  await page.locator('input[type="file"]').setInputFiles("/tmp/datvik-logo.png");
  await page.getByRole("button", { name: "Criar minha empresa" }).click();
  await page.getByRole("button", { name: "Importar meu banco Access" }).first().click();
  await page.locator('input[type="file"]').setInputFiles(join(process.cwd(), "test", "fixtures", "access-sample.accdb"));
  await page.getByRole("button", { name: "Inspecionar meu arquivo" }).click();
  await page.getByRole("button", { name: /Table1/ }).first().waitFor();
  await page.screenshot({ path: "capturas/inspecao-1440.png" });
  await page.getByRole("button", { name: "Migrar para a web" }).click();
  await page.getByRole("heading", { name: "Relatório da minha migração" }).waitFor();
  await page.screenshot({ path: "capturas/relatorio-1440.png" });

  await page.getByRole("button", { name: "Folha de migração" }).first().click();
  await page.waitForTimeout(4600);
  await page.screenshot({ path: "capturas/folha-1440.png" });

  await page.getByRole("button", { name: /Table1/ }).first().click();
  await page.getByRole("heading", { name: "Table1" }).waitFor();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "capturas/crud-1440.png" });

  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 800 ? 844 : 900 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `capturas/crud-${width}.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Folha de migração" }).last().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "capturas/folha-390.png" });

  await browser.close();

  const { copyFileSync } = await import("node:fs");
  copyFileSync("capturas/landing-1440.png", "docs/assets/landing-1440.png");
  copyFileSync("capturas/folha-1440.png", "docs/assets/folha-1440.png");
  copyFileSync("capturas/crud-1440.png", "docs/assets/crud-1440.png");
  copyFileSync("capturas/folha-390.png", "docs/assets/folha-390.png");
  process.stdout.write("screenshots done\n");
} finally {
  server.kill();
}
