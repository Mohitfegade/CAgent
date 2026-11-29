import React from "react";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";

interface Step {
  number: string;
  title: string;
  body: string;
}

const STEPS: Step[] = [
  {
    number: "01",
    title: "Client sends bills",
    body: "A simple upload link for each client. Photo or PDF.",
  },
  {
    number: "02",
    title: "Bills are read and checked",
    body: "Details are extracted and math is checked. Anything unclear is flagged for a person.",
  },
  {
    number: "03",
    title: "Matched with GSTR-2B",
    body: "Import GSTR-2B JSON or CSV files. Missing supplier bills and mismatches are listed with rupees of ITC at risk.",
  },
  {
    number: "04",
    title: "Approve and file separately",
    body: "An accountant reviews and approves every decision, then handles GST portal filing separately. Nothing is filed automatically.",
  },
];

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="how-it-works-heading"
      className="py-16 md:py-24 bg-background"
    >
      <Container>
        <SectionHeading
          id="how-it-works-heading"
          eyebrow="Workflow"
          title="How it works"
          description="Four simple steps from purchase bill upload to GSTR-2B reconciliation."
          className="mb-12 md:mb-16"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 md:gap-8">
          {STEPS.map((step) => (
            <div
              key={step.number}
              className="border border-line rounded-[8px] p-6 lg:p-8 bg-surface flex flex-col"
            >
              <span className="text-3xl md:text-4xl font-bold tracking-tight text-accent mb-4 md:mb-6">
                {step.number}
              </span>
              <h3 className="text-xl font-semibold tracking-tight text-ink mb-3">
                {step.title}
              </h3>
              <p className="text-base text-muted leading-relaxed">
                {step.body}
              </p>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}

export default HowItWorks;
