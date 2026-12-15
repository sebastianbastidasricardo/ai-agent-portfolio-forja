import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestMiniflare } from "../helpers/miniflareSetup";
import { Db } from "../../src/db/client";
import { ConversationsRepo } from "../../src/db/conversations";
import { MessagesRepo } from "../../src/db/messages";
import { LeadsRepo } from "../../src/db/leads";
import { memberTools } from "../../member/tools.local";

// Horarios que "tiene" Cal.com. Igual que la API real, incluye el día final.
let agenda: Record<string, string[]>;
let estadoReserva: number;
let estadoSlots: number;
let reservas: any[];
let env: any;
let tools: any;
let leads: LeadsRepo;
let resumen: (texto: string) => Promise<unknown>;

const S = (f: string, h: string) => `${f}T${h}:00.000-05:00`;
const datos = { startTime: S("2026-12-16", "14:00"), nombre: "Ana", email: "ana@example.com" };
const run = (n: string, input: any) => tools[n].execute(input, {});

beforeEach(async () => {
  const mf = await createTestMiniflare();
  const d1 = await mf.getD1Database("DB");
  const db = new Db(d1 as any);
  leads = new LeadsRepo(db);
  const conv = await new ConversationsRepo(db).getOrCreate("telegram", "u1");
  resumen = (texto) => new MessagesRepo(db).append(conv.id, "assistant", texto);
  env = { DB: d1, BOT_TIER: "pro", CALCOM_API_KEY: "cal_test", CALCOM_EVENT_TYPE_ID: "123" };
  tools = memberTools({ env, getConversationId: () => conv.id });
  agenda = {
    "2026-12-16": [S("2026-12-16", "14:00"), S("2026-12-16", "14:30")],
    "2026-12-17": [S("2026-12-17", "15:00")],
  };
  estadoReserva = 201;
  estadoSlots = 200;
  reservas = [];
  vi.stubGlobal("fetch", async (input: any, init: any) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/slots")) {
      const a = url.searchParams.get("start")!;
      const b = url.searchParams.get("end")!;
      const data = Object.fromEntries(
        Object.entries(agenda).filter(([d]) => d >= a && d <= b).map(([d, s]) => [d, s.map((start) => ({ start }))]),
      );
      return new Response(JSON.stringify({ data }), { status: estadoSlots });
    }
    if (!init?.method || init.method === "GET") {
      return new Response(JSON.stringify({ data: { uid: "abc", meetingUrl: "https://meet.google.com/abc-defg-hij" } }), { status: 200 });
    }
    const body = JSON.parse(init.body);
    reservas.push(body);
    if (estadoReserva < 300) agenda["2026-12-16"] = [S("2026-12-16", "14:30")]; // el horario se ocupa
    return new Response(JSON.stringify({ data: { id: 9, uid: "abc", status: "accepted" } }), { status: estadoReserva });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("guardarContacto", () => {
  it("guarda el contacto aunque no haya Telegram configurado", async () => {
    const r = await run("guardarContacto", { nombre: "Marta", email: "marta@example.com", busca: "Practicante Full Stack" });
    expect(r.guardado).toBe(true);
    expect((await leads.list(10))[0]).toMatchObject({ name: "Marta", contact: "marta@example.com" });
  });
});

describe("verDisponibilidad", () => {
  it("devuelve solo el día pedido y la hora local de la persona", async () => {
    const r = await run("verDisponibilidad", { fecha: "2026-12-16", zonaVisitante: "Europe/Madrid" });
    expect(r.horarios.map((h: any) => h.startTime)).toEqual(agenda["2026-12-16"]);
    expect(r.horarios[0].horaColombia).toBe("Wednesday 2026-12-16, 14:00");
    expect(r.horarios[0].horaVisitante).toBe("Wednesday 2026-12-16, 20:00");
  });
  it("sin espacio, ofrece el siguiente día disponible", async () => {
    const r = await run("verDisponibilidad", { fecha: "2026-12-13" });
    expect(r).toMatchObject({ fecha: "2026-12-16", esOtroDia: true });
  });
  it("si Cal.com falla o falta la clave, no inventa horarios", async () => {
    estadoSlots = 500;
    expect((await run("verDisponibilidad", { fecha: "2026-12-16" })).error).toBe("agenda_no_disponible");
    delete env.CALCOM_API_KEY;
    expect((await run("verDisponibilidad", { fecha: "2026-12-16" })).error).toBe("agenda_no_disponible");
  });
});

describe("agendarCita", () => {
  it("no reserva sin un resumen previo con nombre y correo", async () => {
    await resumen("El jueves hay espacio a las 14:00. ¿Cuál prefiere?");
    expect(await run("agendarCita", datos)).toMatchObject({ agendada: false, error: "falta_confirmacion" });
    expect(reservas).toHaveLength(0);
  });
  it("reserva, registra la cita y no la duplica si se repite", async () => {
    await resumen("Ana, ana@example.com, 14:00. ¿Es correcto?");
    const r = await run("agendarCita", { ...datos, empresa: "Acme", zonaVisitante: "zona mala" });
    expect(r.agendada).toBe(true);
    expect(r.enlaceMeet).toBe("https://meet.google.com/abc-defg-hij");
    expect(reservas[0]).toMatchObject({
      eventTypeId: 123,
      start: "2026-12-16T19:00:00.000Z",
      attendee: { email: "ana@example.com", timeZone: "America/Bogota" },
    });
    const otra = await run("agendarCita", datos);
    expect(otra).toMatchObject({ agendada: true, yaExistia: true });
    expect(reservas).toHaveLength(1);
    expect(await leads.list(10)).toHaveLength(1);
  });
  it("no reserva un horario que no está libre", async () => {
    await resumen("Ana, ana@example.com");
    const r = await run("agendarCita", { ...datos, startTime: S("2026-12-16", "09:00") });
    expect(r).toMatchObject({ agendada: false, error: "horario_ocupado" });
    expect(reservas).toHaveLength(0);
  });
  it("si la reserva falla, no dice que quedó agendada ni guarda la cita", async () => {
    await resumen("Ana, ana@example.com");
    estadoReserva = 500;
    const r = await run("agendarCita", datos);
    expect(r).toMatchObject({ agendada: false, error: "reserva_fallida" });
    estadoReserva = 400;
    expect(await run("agendarCita", datos)).toMatchObject({ agendada: false, error: "correo_rechazado" });
    expect(await leads.list(10)).toHaveLength(0);
  });
});
