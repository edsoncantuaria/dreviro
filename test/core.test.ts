import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { mapAccessType, validateCell, coerceCell, tableToCsv, tableToSql, detectImageMime, checkoutAmountCents, PLANS, type ColumnDef } from "../shared/core";
import { parseAccessFile } from "../server/access";
import { verifyStripeSignature, verifyMercadoPagoSignature } from "../server/providers";

const col = (webType: ColumnDef["webType"], nullable = true): ColumnDef =>
  ({ name: "x", accessType: "text", webType, nullable, warning: null });

describe("type mapping", () => {
  it("maps Access types to web types with warnings", () => {
    expect(mapAccessType("text").web).toBe("text");
    expect(mapAccessType("memo").web).toBe("longtext");
    expect(mapAccessType("currency").web).toBe("money");
    expect(mapAccessType("datetime").web).toBe("date");
    expect(mapAccessType("boolean").web).toBe("boolean");
    expect(mapAccessType("ole")).toEqual({ web: "binary", warning: "binary-not-editable" });
    expect(mapAccessType("attachment").warning).toBe("binary-not-editable");
    expect(mapAccessType("mystery").warning).toBe("unknown-as-text");
  });
});

describe("validation and coercion", () => {
  it("validates by type", () => {
    expect(validateCell(col("integer"), 3)).toBeNull();
    expect(validateCell(col("integer"), 3.5)).toBe("integer");
    expect(validateCell(col("money"), "x")).toBe("number");
    expect(validateCell(col("date"), "2026-13-40")).toBe("date");
    expect(validateCell(col("text", false), null)).toBe("required");
    expect(validateCell(col("boolean"), true)).toBeNull();
  });
  it("coerces input", () => {
    expect(coerceCell(col("money"), "12,50")).toBe(12.5);
    expect(coerceCell(col("boolean"), "true")).toBe(true);
    expect(coerceCell(col("date"), "2026-01-02T10:00:00Z")).toBe("2026-01-02");
    expect(coerceCell(col("text"), "")).toBeNull();
  });
});

describe("export", () => {
  const columns: ColumnDef[] = [
    { name: "nome", accessType: "text", webType: "text", nullable: true, warning: null },
    { name: "saldo", accessType: "currency", webType: "money", nullable: true, warning: null },
    { name: "ativo", accessType: "boolean", webType: "boolean", nullable: true, warning: null },
  ];
  const rows = [{ nome: "A, B", saldo: 10.5, ativo: true }, { nome: "O'Brien", saldo: null, ativo: false }];
  it("writes CSV with quoting", () => {
    const csv = tableToCsv(columns, rows);
    expect(csv).toContain('nome,saldo,ativo');
    expect(csv).toContain('"A, B",10.5,true');
  });
  it("writes SQL CREATE + INSERT with escaping", () => {
    const sql = tableToSql({ name: "Clientes", columns, rowCount: 2 }, rows);
    expect(sql).toContain('CREATE TABLE "Clientes"');
    expect(sql).toContain("DECIMAL(19,4)");
    expect(sql).toContain("'O''Brien'");
    expect(sql).toContain("TRUE");
  });
});

describe("logo magic bytes", () => {
  it("detects png/jpeg/webp and rejects text", () => {
    expect(detectImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]))).toBe("image/png");
    expect(detectImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0]))).toBe("image/jpeg");
    expect(detectImageMime(new TextEncoder().encode("not an image"))).toBeNull();
  });
});

describe("plans and checkout amounts", () => {
  it("has coherent limits and partial amounts", () => {
    expect(PLANS.map((p) => p.id)).toEqual(["free", "pro", "team"]);
    expect(checkoutAmountCents(4900, 100)).toBe(4900);
    expect(checkoutAmountCents(4900, 50)).toBe(2450);
    expect(() => checkoutAmountCents(4900, 30)).toThrow();
  });
});

describe("webhook signatures", () => {
  it("verifies Stripe HMAC", () => {
    const payload = '{"type":"checkout.session.completed"}';
    const t = Math.floor(Date.now() / 1000);
    const sig = createHmac("sha256", "whsec_test").update(`${t}.${payload}`).digest("hex");
    expect(verifyStripeSignature(payload, `t=${t},v1=${sig}`, "whsec_test")).toBe(true);
    expect(verifyStripeSignature(payload, `t=${t},v1=${sig}`, "wrong")).toBe(false);
    expect(verifyStripeSignature(payload, undefined, "whsec_test")).toBe(false);
  });
  it("verifies Mercado Pago HMAC", () => {
    const manifest = "id:123;request-id:req-1;ts:1700000000;";
    const sig = createHmac("sha256", "mp-secret").update(manifest).digest("hex");
    expect(verifyMercadoPagoSignature(`ts=1700000000,v1=${sig}`, "req-1", "123", "mp-secret")).toBe(true);
    expect(verifyMercadoPagoSignature(`ts=1700000000,v1=${sig}`, "req-1", "999", "mp-secret")).toBe(false);
  });
});

describe("real Access fixture", () => {
  it("parses tables, types and rows from the sample .accdb", () => {
    const buffer = readFileSync(new URL("./fixtures/access-sample.accdb", import.meta.url));
    const parsed = parseAccessFile(buffer);
    expect(parsed.tables.length).toBeGreaterThanOrEqual(2);
    const t1 = parsed.tables.find((t) => t.name === "Table1");
    expect(t1).toBeDefined();
    const types = Object.fromEntries(t1!.columns.map((c) => [c.name, c.webType]));
    expect(types["A"]).toBe("text");
    expect(types["E"]).toBe("integer");
    expect(types["F"]).toBe("number");
    expect(types["G"]).toBe("date");
    expect(types["H"]).toBe("money");
    expect(types["I"]).toBe("boolean");
    expect(t1!.rows.length).toBe(2);
    expect(t1!.rows[1]?.["H"]).toBe(3.5);
    expect(t1!.rows[1]?.["I"]).toBe(true);
  });
  it("rejects an invalid file", () => {
    expect(() => parseAccessFile(Buffer.from("definitely not access"))).toThrow("invalid-file");
  });
});
