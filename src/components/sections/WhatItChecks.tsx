import React from "react";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";

interface CheckItem {
  title: string;
  description: string;
}

const CHECK_ITEMS: CheckItem[] = [
  {
    title: "Is the bill in GSTR-2B?",
    description:
      "Matches approved purchase bills against imported GSTR-2B JSON or CSV files and shows the rupees of input tax credit at risk.",
  },
  {
    title: "Do the GSTIN and tax math add up?",
    description:
      "Checks supplier GSTINs, invoice totals, and item GST rates—like notebooks, registers, and pens—and flags mismatches for review.",
  },
  {
    title: "Near-matches and period shifts",
    description:
      "Catches small rounding differences, minor invoice number typos, and bills reported in an adjacent GSTR-2B period.",
  },
  {
    title: "Rule citations and the 14th cutoff",
    description:
      "Links flags to GST rule references and tracks GSTR-2B timing. Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.",
  },
];

export function WhatItChecks() {
  return (
    <section aria-labelledby="what-it-checks-heading" className="py-16 md:py-24 bg-surface">
      <Container>
        <SectionHeading
          id="what-it-checks-heading"
          title="What gets checked for you."
          className="mb-12 md:mb-16"
        />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
          {CHECK_ITEMS.map((item) => (
            <div
              key={item.title}
              className="border border-line p-6 lg:p-8 rounded-[8px] bg-background"
            >
              <h3 className="text-xl font-semibold tracking-tight text-ink mb-3">
                {item.title}
              </h3>
              <p className="text-base text-muted leading-relaxed">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}

export default WhatItChecks;
