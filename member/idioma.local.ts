// member/idioma.local.ts
// Detecta el idioma del último mensaje del visitante y arma una nota corta que
// se pega a ese mensaje (solo para el modelo, no se guarda). Gemini Flash-Lite
// ignoraba a veces el modo espejo porque el contexto está casi todo en español.
// Mensajes cortos o ambiguos ("3pm", "ok", un correo) no llevan nota: el
// modelo sigue en el idioma que venía.

export type Idioma = "en" | "es" | "pt";

const PALABRAS: Record<Idioma, string[]> = {
  es: [
    "hola", "que", "qué", "quien", "quién", "quienes", "cómo", "el", "la", "los", "las", "del", "es",
    "son", "tiene", "sabe", "para", "por", "con", "una", "y", "me", "mi", "porfa", "gracias", "sí",
    "dónde", "donde", "cuándo", "cuando", "cuál", "cual", "cuales", "agendar", "agendarme", "quiero",
    "puede", "buenas", "buenos", "días", "tardes", "noches", "eres", "usted", "estudia", "trabaja",
    "proyectos", "muéstrame", "muestrame", "otro", "otros", "también", "necesito", "busco", "vive",
    "habilidades", "experiencia", "disponible", "tecnologías", "tecnologias", "certificados", "hola",
    "estudios", "hoja", "vida", "cuánto", "cuanto", "hace", "sus", "su", "lo", "le", "está", "esta",
  ],
  en: [
    "hi", "hello", "hey", "the", "is", "are", "who", "what", "how", "does", "do", "can", "you", "he",
    "his", "him", "i", "i'm", "im", "want", "to", "and", "of", "with", "for", "have", "has", "thanks",
    "thank", "please", "yes", "interview", "schedule", "book", "where", "when", "which", "there",
    "good", "morning", "about", "tell", "me", "my", "show", "any", "projects", "work", "lives", "know",
    "tech", "stack", "skills", "experience", "available", "certifications", "certificates", "resume",
    "this", "that", "why", "could", "would", "should", "it", "they", "an", "your", "from", "built",
    "worked", "speak", "english", "languages", "hire", "hiring", "meet", "call", "time", "nice", "cool",
  ],
  pt: [
    "você", "voce", "olá", "ola", "obrigado", "obrigada", "não", "nao", "sim", "tem", "ele", "quem",
    "está", "uma", "do", "da", "dos", "das", "mora", "onde", "quando", "qual", "trabalho", "projetos",
    "gostaria", "agendar", "entrevista", "sobre", "seu", "sua", "pode", "bom", "dia", "tarde",
  ],
};

const NOTA: Record<Idioma, string> = {
  en: "(Note for the agent: the visitor wrote in English. Reply only in English.)",
  es: "(Nota para el agente: la persona escribió en español. Responda solo en español.)",
  pt: "(Nota para o agente: a pessoa escreveu em português. Responda somente em português do Brasil.)",
};

export function detectarIdioma(texto: string): Idioma | null {
  const limpio = texto.toLowerCase().replace(/\S+@\S+/g, " ").replace(/https?:\/\/\S+/g, " ");
  const palabras = limpio.match(/[a-záéíóúñüçãõâêô]+/g) ?? [];
  const puntos: Record<Idioma, number> = { en: 0, es: 0, pt: 0 };
  for (const p of palabras) {
    for (const idioma of Object.keys(PALABRAS) as Idioma[]) {
      if (PALABRAS[idioma].includes(p)) puntos[idioma] += 1;
    }
  }
  if (/[¿¡ñ]/.test(limpio)) puntos.es += 2;
  if (/[ãõç]/.test(limpio)) puntos.pt += 2;
  if (/[áéíóú]/.test(limpio)) {
    puntos.es += 1;
    puntos.pt += 1;
  }

  const orden = (Object.keys(puntos) as Idioma[]).sort((a, b) => puntos[b] - puntos[a]);
  const [primero, segundo] = orden;
  if (puntos[primero] < 1 || puntos[primero] === puntos[segundo]) return null;
  return primero;
}

/** Texto del último mensaje con la nota de idioma, si se detectó uno claro. */
export function conNotaDeIdioma(texto: string): string {
  const idioma = detectarIdioma(texto);
  return idioma ? `${texto}\n\n${NOTA[idioma]}` : texto;
}
