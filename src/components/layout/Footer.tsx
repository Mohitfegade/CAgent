import React from "react";
import Link from "next/link";
import { siteConfig } from "@/config/site";
import { Container } from "@/components/ui/Container";

export function Footer() {
  const currentYear = 2026;

  return (
    <footer className="border-t border-line bg-background py-12">
      <Container>
        <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div className="max-w-md space-y-3">
            <span className="text-lg font-semibold tracking-tight text-ink">
              {siteConfig.name}
            </span>
            <p className="text-sm leading-relaxed text-muted">
              Organizes purchase bills and matches them with GSTR-2B. Filing is done
              by the shop owner or a professional.
            </p>
          </div>

          <div className="flex flex-col gap-3 text-sm md:items-end">
            <nav aria-label="Footer" className="flex flex-wrap gap-x-3 gap-y-1 md:justify-end">
              {siteConfig.navLinks && siteConfig.navLinks.length > 0 &&
                siteConfig.navLinks.map((link) => {
                  const href = link.href.startsWith("#") ? `/${link.href}` : link.href;
                  return (
                    <Link
                      key={link.href}
                      href={href}
                      className="inline-flex min-h-[48px] items-center px-2 py-2 text-muted transition-colors hover:text-ink rounded-[6px] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      {link.label}
                    </Link>
                  );
                })}
              <Link
                href="/terms"
                className="inline-flex min-h-[48px] items-center px-2 py-2 text-muted transition-colors hover:text-ink rounded-[6px] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                Terms of Service
              </Link>
              <Link
                href="/privacy"
                className="inline-flex min-h-[48px] items-center px-2 py-2 text-muted transition-colors hover:text-ink rounded-[6px] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                Privacy Policy
              </Link>
            </nav>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-2 md:justify-end">
              <Link
                href={siteConfig.authLinks?.login ?? "/login"}
                className="inline-flex min-h-[48px] items-center px-2 py-2 text-muted transition-colors hover:text-ink rounded-[6px] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {siteConfig.authLabels?.login ?? "Log in"}
              </Link>
              <Link
                href={siteConfig.authLinks?.signup ?? "/signup"}
                className="inline-flex min-h-[48px] items-center px-2 py-2 text-muted transition-colors hover:text-ink rounded-[6px] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {siteConfig.authLabels?.signup ?? "Create account"}
              </Link>
              <a
                href={`mailto:${siteConfig.contactEmail}`}
                className="inline-flex min-h-[48px] items-center px-2 py-2 text-muted underline underline-offset-4 transition-colors hover:text-ink rounded-[6px] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent break-all sm:break-normal"
              >
                {siteConfig.contactEmail}
              </a>
            </div>

            <p className="text-xs text-muted">
              &copy; {currentYear} {siteConfig.name}. All rights reserved.
            </p>
          </div>
        </div>
      </Container>
    </footer>
  );
}

export default Footer;
