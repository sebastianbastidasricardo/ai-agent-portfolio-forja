// Arma el SQL con las instrucciones y los documentos del agente.
// Uso, desde la carpeta starter:
//   pnpm exec tsx member/subir-contenido.ts contenido.sql
//   pnpm exec wrangler d1 execute DB --remote --file=contenido.sql
import { readFileSync, writeFileSync } from "node:fs";
import { renderBusinessContext } from "../src/businessContext";

const leer = (f: string) => readFileSync(f, "utf8").replace(/\r\n/g, "\n").trim();
const sql = (s: string) => `'${s.replaceAll("'", "''")}'`;

const ajustes: Record<string, string> = {
  custom_instructions: `${leer("member/ajustes-instrucciones.md")}\n\n${leer("../1-instrucciones.md")}`,
  // Los documentos van completos: el bot responde sin buscar y el verificador ve todo.
  business_context: [renderBusinessContext(), leer("../2-sobre-sebastian.md"), leer("../3-proyectos.md")].join("\n\n"),
  buffer_seconds: "1",
  temperature: "0.2",
  multi_language: "1",
  sales_hunter: "0",
  disabled_tools: "scheduleAppointment,catalogQuery,searchKb,captureLead",
  daily_report: "0",
};

const filas = Object.entries(ajustes).map(
  ([k, v]) =>
    `INSERT INTO settings (key, value, updated_at) VALUES (${sql(k)}, ${sql(v)}, ${Date.now()}) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;`,
);
writeFileSync(process.argv[2], filas.join("\n"));
console.log(Object.entries(ajustes).map(([k, v]) => `${k}: ${v.length}`).join(" | "));
