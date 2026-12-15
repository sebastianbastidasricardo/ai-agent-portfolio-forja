// member/config.local.ts — generado por `forja init`. Edítalo cuando quieras.
// NUNCA se sobrescribe al actualizar el bot.

export const memberConfig = {
  businessName: "Sebastian Bastidas Ricardo",
  botName: "Agente de Sebastian",
  language: "es" as "es" | "en" | "pt",
  tier: "pro" as "free" | "pro",
  timezone: "America/Bogota",
  // Moneda con la que el bot habla de precios ($ | € | R$). El bot la lee de
  // aquí si no la cambiaste en el panel (setting bot_currency manda si existe).
  currency: "$",
  contactEmail: "sebastianbastidasricardo@gmail.com",
};
export type MemberConfig = typeof memberConfig;

export const businessConfig = {
  hours: "Entrevistas de 30 minutos por Google Meet, de lunes a viernes, de 2:00 p. m. a 5:00 p. m., hora de Colombia (UTC-5), con mínimo 24 horas de anticipación",
  services: [] as { name: string; price: number }[],
  location: "Cali, Colombia. Trabajo remoto, híbrido o presencial desde Cali",
  paymentMethods: [] as string[],
  contactPhone: "",
  customFields: {
  "queEs": "Portafolio de Sebastian Bastidas Ricardo, desarrollador Full Stack y de agentes de IA. No es un negocio: el agente habla de Sebastian en tercera persona con reclutadores, líderes técnicos y empresas",
  "disponibilidad": "Tiempo completo desde enero de 2027. Busca iniciar su etapa productiva del SENA con contrato de aprendizaje y también está abierto a un contrato laboral",
  "sinExperienciaConfirmada": "No hay experiencia confirmada de Sebastian con Java, Kubernetes, Docker, AWS, Google Cloud, Angular, Vue, Next.js, PHP, Laravel, C#, .NET, Go, Ruby, Django, Flutter ni Terraform. / Sebastian has no confirmed experience with Java, Kubernetes, Docker, AWS, Google Cloud, Angular, Vue, Next.js, PHP, Laravel, C#, .NET, Go, Ruby, Django, Flutter or Terraform. These are not among his technologies",
  "portafolio": "https://sebastianbastidas.pages.dev",
  "correo": "sebastianbastidasricardo@gmail.com",
  "agendarEntrevista": "https://cal.com/sebastian-bastidas-ricardo-0w1elt/interview",
  "hojaDeVida": "https://sebastianbastidas.pages.dev/cv/sebastian-bastidas-cv.pdf",
  "linkedin": "https://www.linkedin.com/in/sebastianbastidas-software/",
  "github": "https://github.com/sebastianbastidasricardo",
  "tono": "profesional, cálido y seguro, nunca exagerado. En español, tratar de usted"
} as Record<string, string>,
};

import type { CommentFunnel } from "../src/channels/comment-funnel";
export const commentFunnels: CommentFunnel[] = [];

export const catalog: { name: string; price: number; description?: string; sku?: string }[] = [];
