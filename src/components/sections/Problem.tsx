import React from "react";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";

const FACTS = [
  {
    figure: "₹50 a day",
    description: "late fee on a GST return (per day, up to a cap)",
  },
  {
    figure: "Section 50",
    description: "Interest under Section 50 on delayed tax payment or wrong credit claimed",
  },
  {
    figure: "14th",
    description:
      "Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.",
  },
];

export function Problem() {
  return (
    <section aria-labelledby="problem-heading" className="bg-surface py-16 md:py-24 border-y border-line">
      <Container>
        <SectionHeading
          id="problem-heading"
          title="Missed dates cost real money."
          className="mb-12 md:mb-16"
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
          {FACTS.map((fact) => (
            <div
              key={fact.figure}
              className="border border-line rounded-[8px] p-6 lg:p-8 bg-background flex flex-col justify-start"
            >
              <div className="text-4xl md:text-5xl font-bold tracking-tight text-ink mb-3">
                {fact.figure}
              </div>
              <p className="text-base text-muted leading-relaxed">
                {fact.description}
              </p>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}

export default Problem;
