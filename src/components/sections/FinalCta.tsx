import React from "react";
import { Container } from "@/components/ui/Container";
import { Button } from "@/components/ui/Button";
import { siteConfig } from "@/config/site";

export function FinalCta() {
  return (
    <section
      id="contact"
      aria-labelledby="final-cta-heading"
      className="border-t border-line bg-background py-20 md:py-28"
    >
      <Container>
        <div className="flex flex-col items-center text-center">
          <h2
            id="final-cta-heading"
            className="mb-4 text-3xl font-bold tracking-tight text-ink sm:text-4xl md:text-5xl"
          >
            Ready to sort your GST paperwork?
          </h2>
          <p className="mb-8 max-w-[560px] text-lg text-muted">
            Create your accounting firm account to add clients, collect purchase bills, and reconcile them against GSTR-2B.
          </p>
          <Button
            href={siteConfig.authLinks.signup}
            variant="primary"
            className="w-full sm:w-auto"
          >
            Create firm account
          </Button>
        </div>
      </Container>
    </section>
  );
}

export default FinalCta;
