// member/tools.local.ts — TUS funciones extra del bot ("tools").
//
// Esta carpeta (member/) es TUYA: `forjabot update` NUNCA la toca.
//
// Agenda de entrevistas con Cal.com (API v2). Reemplaza a `scheduleAppointment`
// de Forja, que no consulta horarios. Cal.com es la única fuente de verdad:
// días, horas, duración y anticipación mínima se cambian allá, no aquí.
//
// Necesita: CALCOM_API_KEY (secret) y CALCOM_EVENT_TYPE_ID (wrangler.toml).
import { tool } from "ai";
import { z } from "zod";
import type { MemberToolCtx } from "../src/tools/member";
import type { Env } from "../src/env";
import { Db } from "../src/db/client";
import { LeadsRepo, leadMetadata } from "../src/db/leads";
import { createBooking, getAvailableSlots } from "../src/integrations/calcom";
import { messageOwner } from "../src/tools/handoffHuman";

const ZONA_COLOMBIA = "America/Bogota";
const ENLACE_RESPALDO = "https://cal.com/sebastian-bastidas-ricardo-0w1elt/interview";
const DIAS_A_BUSCAR = 7;

const SIN_AGENDA = {
  error: "agenda_no_disponible" as const,
  enlace: ENLACE_RESPALDO,
  message:
    "No se pudo consultar la agenda. NO inventes horarios. Intenta una vez más; si vuelve a fallar, dilo con sinceridad y envía el enlace.",
};

function eventTypeId(env: Env): number | null {
  const id = Number(env.CALCOM_EVENT_TYPE_ID);
  return env.CALCOM_API_KEY && Number.isInteger(id) && id > 0 ? id : null;
}

function zonaValida(zona?: string): string | null {
  if (!zona) return null;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zona });
    return zona;
  } catch {
    return null;
  }
}

function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Día (AAAA-MM-DD) de un instante, visto desde Colombia. */
function fechaColombia(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONA_COLOMBIA }).format(ms);
}

/** "Wednesday 2026-12-16, 14:30" en la zona pedida; el modelo lo traduce. */
function legible(ms: number, zona: string): string {
  const dia = new Intl.DateTimeFormat("en", { timeZone: zona, weekday: "long" }).format(ms);
  const fecha = new Intl.DateTimeFormat("en-CA", { timeZone: zona }).format(ms);
  const hora = new Intl.DateTimeFormat("en-GB", {
    timeZone: zona,
    hour: "2-digit",
    minute: "2-digit",
  }).format(ms);
  return `${dia} ${fecha}, ${hora}`;
}

/** Horarios libres SOLO de ese día: Cal.com incluye también el día final del rango. */
async function horariosDelDia(env: Env, id: number, fecha: string) {
  const res = await getAvailableSlots(env, id, fecha, ZONA_COLOMBIA);
  if (!res.ok) return res;
  return { ok: true as const, slots: res.slots.filter((s) => fechaColombia(Date.parse(s)) === fecha) };
}

function verDisponibilidad(ctx: MemberToolCtx) {
  return tool({
    description:
      "Consulta los horarios LIBRES reales para una entrevista de 30 minutos con Sebastian. Úsala SIEMPRE antes de ofrecer o confirmar un horario. Si ese día no hay espacio, devuelve el siguiente día disponible. Ofrece 2 o 3 opciones, aclarando 'hora de Colombia'.",
    inputSchema: z.object({
      fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Día a consultar, AAAA-MM-DD"),
      zonaVisitante: z
        .string()
        .optional()
        .describe("Zona horaria IANA de la persona si está en otro país (ej. 'America/New_York', 'Europe/Madrid')"),
    }),
    execute: async ({ fecha, zonaVisitante }) => {
      const id = eventTypeId(ctx.env);
      if (!id) {
        console.warn("[agenda] falta CALCOM_API_KEY o CALCOM_EVENT_TYPE_ID");
        return SIN_AGENDA;
      }
      if (Number.isNaN(Date.parse(`${fecha}T00:00:00Z`))) {
        return { error: "fecha_invalida" as const, message: "Esa fecha no existe. Pregunta qué día le sirve." };
      }

      let dia = fecha;
      let res = await horariosDelDia(ctx.env, id, dia);
      if (!res.ok) return SIN_AGENDA;

      if (!res.slots.length) {
        const dias = Array.from({ length: DIAS_A_BUSCAR }, (_, i) => sumarDias(fecha, i + 1));
        const siguientes = await Promise.all(dias.map((d) => horariosDelDia(ctx.env, id, d)));
        for (const [i, r] of siguientes.entries()) {
          // Sin este día no se puede afirmar cuál es el siguiente disponible.
          if (!r.ok) return SIN_AGENDA;
          if (r.slots.length) {
            dia = dias[i];
            res = r;
            break;
          }
        }
      }
      if (!res.slots.length) {
        return {
          fechaPedida: fecha,
          horarios: [],
          message: `No hay horarios entre ${fecha} y ${sumarDias(fecha, DIAS_A_BUSCAR)}. Ofrece consultar otra fecha.`,
        };
      }

      const zona = zonaValida(zonaVisitante);
      return {
        fechaPedida: fecha,
        fecha: dia,
        esOtroDia: dia !== fecha,
        horarios: res.slots.map((startTime) => {
          const ms = Date.parse(startTime);
          return {
            startTime,
            horaColombia: legible(ms, ZONA_COLOMBIA),
            ...(zona && zona !== ZONA_COLOMBIA ? { horaVisitante: legible(ms, zona) } : {}),
          };
        }),
      };
    },
  });
}

// Se llama `agendarCita` a propósito: Forja reconoce ese nombre y usa el modelo
// más capaz en los flujos de varios pasos.
// Cal.com crea el Google Meet al reservar; a veces tarda un instante.
// Se consulta la reserva hasta 3 veces. Sin enlace, la cita igual es válida.
async function enlaceDeMeet(env: MemberToolCtx["env"], uid: string): Promise<string | undefined> {
  for (let intento = 0; intento < 3; intento++) {
    if (intento > 0) await new Promise((r) => setTimeout(r, 1200));
    try {
      const res = await fetch(`https://api.cal.com/v2/bookings/${encodeURIComponent(uid)}`, {
        headers: { Authorization: `Bearer ${env.CALCOM_API_KEY}`, "cal-api-version": "2026-02-25" },
      });
      if (!res.ok) continue;
      const d = ((await res.json()) as { data?: { meetingUrl?: string; location?: string } }).data;
      const url = [d?.meetingUrl, d?.location].find((u) => typeof u === "string" && u.startsWith("https://"));
      if (url) return url;
    } catch (e) {
      console.error("[agenda] no se pudo leer el enlace de Meet:", e);
    }
  }
  return undefined;
}

function agendarCita(ctx: MemberToolCtx) {
  return tool({
    description:
      "Reserva la entrevista con Sebastian en su calendario. Úsala UNA sola vez y solo después de que la persona eligió un horario de verDisponibilidad, dio nombre y correo, y CONFIRMÓ el resumen (nombre, correo, día y hora). Solo puedes decir que quedó agendada si devuelve agendada: true.",
    inputSchema: z.object({
      startTime: z.string().describe("startTime EXACTO devuelto por verDisponibilidad"),
      nombre: z.string().min(1).describe("Nombre de la persona"),
      email: z
        .string()
        .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, "correo inválido")
        .describe("Correo donde llega la invitación"),
      zonaVisitante: z.string().optional().describe("Zona horaria IANA de la persona si no está en Colombia"),
      empresa: z.string().optional().describe("Empresa, si la dio"),
      tema: z.string().optional().describe("Cargo o tema de la reunión, si lo dio"),
    }),
    execute: async ({ startTime, nombre, email, zonaVisitante, empresa, tema }) => {
      const env = ctx.env;
      const id = eventTypeId(env);
      if (!id) {
        console.warn("[agenda] falta CALCOM_API_KEY o CALCOM_EVENT_TYPE_ID");
        return { agendada: false, ...SIN_AGENDA };
      }
      const inicio = Date.parse(startTime);
      if (Number.isNaN(inicio)) {
        return {
          agendada: false,
          error: "horario_invalido" as const,
          message: "Usa el startTime exacto de verDisponibilidad.",
        };
      }

      const db = new Db(env.DB);
      const convId = ctx.getConversationId();
      const horaColombia = legible(inicio, ZONA_COLOMBIA);

      // Candado: la persona tuvo que ver un resumen con su nombre y correo antes de
      // reservar. Sin esto el modelo llegó a agendar con un correo inventado.
      const mensajes = convId
        ? await db.all<{ content: string }>(
            "SELECT content FROM messages WHERE conversation_id = ? AND role = 'assistant' ORDER BY created_at DESC LIMIT 10",
            [convId],
          )
        : [];
      const huboResumen = mensajes.some((m) => {
        const texto = m.content.toLowerCase();
        return texto.includes(email.toLowerCase()) && texto.includes(nombre.trim().toLowerCase());
      });
      if (!huboResumen) {
        return {
          agendada: false,
          error: "falta_confirmacion" as const,
          message:
            "NO se agendó nada. Si la persona no ha dado su nombre o su correo, pídeselos; nunca los inventes. Si ya los dio, escribe un resumen con nombre, correo, día y hora de Colombia, y pregunta si es correcto. Llama esta herramienta solo cuando responda que sí.",
        };
      }

      const libres = await horariosDelDia(env, id, fechaColombia(inicio));
      if (!libres.ok) return { agendada: false, ...SIN_AGENDA };
      if (!libres.slots.some((s) => Date.parse(s) === inicio)) {
        // Ocupado por esta misma conversación: el modelo repitió la llamada.
        const previas = await db.all<{ metadata: string | null }>(
          "SELECT metadata FROM leads WHERE conversation_id = ? AND intent LIKE 'Cita ·%'",
          [convId],
        );
        if (previas.some((p) => Date.parse(String(leadMetadata(p).calStart ?? "")) === inicio)) {
          return { agendada: true, yaExistia: true, horaColombia, message: "Esta entrevista ya estaba agendada." };
        }
        return {
          agendada: false,
          error: "horario_ocupado" as const,
          message: "Ese horario ya no está libre. Discúlpate en una frase y ofrece otros con verDisponibilidad.",
        };
      }

      const notas = [empresa ? `Empresa: ${empresa}` : "", tema ? `Tema: ${tema}` : ""].filter(Boolean).join(" · ");
      const reserva = await createBooking(env, {
        eventTypeId: id,
        start: new Date(inicio).toISOString(),
        name: nombre,
        email,
        timeZone: zonaValida(zonaVisitante) ?? ZONA_COLOMBIA,
        notes: notas || undefined,
      });
      if (!reserva.ok && reserva.reason === "http_400") {
        // Cal.com valida el correo: un dominio mal escrito llega aquí.
        return {
          agendada: false,
          error: "correo_rechazado" as const,
          enlace: ENLACE_RESPALDO,
          message:
            "La reserva NO se hizo: el calendario rechazó los datos, casi siempre porque el correo está mal escrito o no recibe mensajes. Pide revisar el correo o dar otro. Si el correo nuevo también falla, envía el enlace.",
        };
      }
      if (!reserva.ok) {
        return {
          agendada: false,
          error: "reserva_fallida" as const,
          enlace: ENLACE_RESPALDO,
          message:
            "La reserva NO se confirmó. Dilo con sinceridad. Vuelve a consultar verDisponibilidad e intenta una vez más; si falla otra vez, envía el enlace.",
        };
      }

      // La cita ya existe en Cal.com: si falla el registro local, sigue siendo válida.
      try {
        await new LeadsRepo(db, env).create({
          conversationId: convId,
          channelUserId: null,
          name: nombre,
          contact: email,
          intent: `Cita · Entrevista · ${horaColombia}`,
          notes: notas || undefined,
          metadata: {
            servicio: "Entrevista",
            fecha: fechaColombia(inicio),
            hora: horaColombia.slice(-5),
            calBooking: String(reserva.bookingId),
            calBookingUid: reserva.uid ?? null,
            calStart: new Date(inicio).toISOString(),
            estado: "Reservada (Cal.com)",
          },
        });
      } catch (e) {
        console.error("[agenda] la cita quedó en Cal.com, pero no en el panel:", e);
      }

      // Aviso a Sebastian por Telegram. Nunca bloquea la respuesta.
      await messageOwner(env, {
        heading: "📅 Nueva entrevista agendada",
        body: [`${nombre} · ${email}`, `${horaColombia} (hora de Colombia)`, notas].filter(Boolean).join("\n"),
      }).catch((e) => console.error("[agenda] aviso a Sebastian falló:", e));

      const meet = reserva.uid ? await enlaceDeMeet(env, reserva.uid) : undefined;
      return {
        agendada: true,
        horaColombia,
        correo: email,
        ...(meet ? { enlaceMeet: meet } : {}),
        message: meet
          ? "Quedó agendada. Responde con la plantilla de confirmación: día y hora (Colombia y, si aplica, la de la persona), el enlace de Google Meet tal cual en su propia línea, que la invitación ya se envió a su correo y que desde ese correo puede cambiarla o cancelarla. Cierra con una despedida cálida."
          : "Quedó agendada. Responde con la plantilla de confirmación: día y hora, que la invitación con el enlace de Google Meet ya se envió a su correo y que desde ahí puede cambiarla o cancelarla. Cierra con una despedida cálida.",
      };
    },
  });
}

// Reemplaza a captureLead de Forja (apagado en el panel) para que el contacto
// también le llegue a Sebastian por Telegram.
function guardarContacto(ctx: MemberToolCtx) {
  return tool({
    description:
      "Guarda el contacto de alguien interesado que NO quiere agendar, para que Sebastian le escriba. Úsala solo si la persona aceptó dejar sus datos. Incluye un resumen de lo que busca.",
    inputSchema: z.object({
      nombre: z.string().min(1).describe("Nombre de la persona"),
      email: z
        .string()
        .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, "correo inválido")
        .describe("Correo de la persona"),
      empresa: z.string().optional().describe("Empresa, si la dio"),
      busca: z.string().min(1).describe("Qué busca, en una o dos frases"),
    }),
    execute: async ({ nombre, email, empresa, busca }) => {
      const env = ctx.env;
      const id = await new LeadsRepo(new Db(env.DB), env).create({
        conversationId: ctx.getConversationId(),
        channelUserId: null,
        name: nombre,
        contact: email,
        intent: busca.slice(0, 300),
        notes: empresa ? `Empresa: ${empresa}` : undefined,
      });
      await messageOwner(env, {
        heading: "🙋 Nuevo contacto en tu portafolio",
        body: [`${nombre} · ${email}`, empresa, busca].filter(Boolean).join("\n"),
      }).catch((e) => console.error("[contacto] aviso a Sebastian falló:", e));
      return { guardado: true, contactoId: id, message: "Contacto guardado. Dile que Sebastian le escribirá." };
    },
  });
}

export function memberTools(ctx: MemberToolCtx): Record<string, unknown> {
  // Sin evento de Cal.com configurado no hay agenda que ofrecer.
  if (!ctx.env.CALCOM_EVENT_TYPE_ID) return {};
  return {
    guardarContacto: guardarContacto(ctx),
    verDisponibilidad: verDisponibilidad(ctx),
    agendarCita: agendarCita(ctx),
  };
}
