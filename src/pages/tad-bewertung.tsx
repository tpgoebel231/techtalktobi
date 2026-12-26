import { TadBewertung } from "@/components/tad-bewertung";
import { Container } from "@/components/container";

export function TadBewertungPage() {
  return (
    <Container className="py-10 sm:py-16">
      <p className="font-mono text-[11px] tracking-widest text-accent uppercase">
        Tesla Assisted Driving
      </p>
      <h1 className="mt-3 max-w-3xl font-display text-4xl leading-tight text-fg sm:text-6xl">
        TAD-Bewertung
      </h1>
      <p className="mt-4 max-w-2xl text-lg text-muted">
        Für Fahrerinnen und Fahrer von Tesla Assisted Driving in Deutschland und der Schweiz.
        TAD ist ein überwachtes Fahrerassistenzsystem der Stufe 2. Du bleibst Fahrer und musst
        jederzeit eingreifen können.
      </p>
      <p className="mt-3 max-w-2xl text-sm text-muted">
        Die Werte sind subjektive Einschätzungen aus dem Alltag, keine Messung und keine
        Freigabe. Eine Stimme gilt pro Gerät und Version. Du kannst deine Stimme später ändern.
      </p>
      <div className="mt-10">
        <TadBewertung />
      </div>
    </Container>
  );
}
