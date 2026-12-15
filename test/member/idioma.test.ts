import { describe, expect, it } from "vitest";
import { conNotaDeIdioma, detectarIdioma } from "../../member/idioma.local";

describe("detectarIdioma", () => {
  it("reconoce inglés, español y portugués", () => {
    expect(detectarIdioma("Who is Sebastian?")).toBe("en");
    expect(detectarIdioma("Hi how are you?")).toBe("en");
    expect(detectarIdioma("What's his tech stack?")).toBe("en");
    expect(detectarIdioma("Skills?")).toBe("en");
    expect(detectarIdioma("Gracias")).toBe("es");
    expect(detectarIdioma("Quien eres tú?")).toBe("es");
    expect(detectarIdioma("Agendarme la entrevista porfa")).toBe("es");
    expect(detectarIdioma("¿Qué certificados tiene?")).toBe("es");
    expect(detectarIdioma("Olá, você pode me falar sobre ele?")).toBe("pt");
  });
  it("no decide en mensajes cortos o ambiguos", () => {
    expect(detectarIdioma("3pm")).toBeNull();
    expect(detectarIdioma("ok")).toBeNull();
    expect(detectarIdioma("Correcto")).toBeNull();
    expect(detectarIdioma("No")).toBeNull();
    expect(detectarIdioma("Sebastian Bastidas, ana@example.com")).toBeNull();
  });
  it("agrega la nota solo cuando hay idioma claro", () => {
    expect(conNotaDeIdioma("Who is Sebastian?")).toContain("Reply only in English");
    expect(conNotaDeIdioma("3pm")).toBe("3pm");
  });
});
