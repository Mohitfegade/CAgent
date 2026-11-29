import React from "react";
import Link from "next/link";
import { siteConfig } from "@/config/site";
import { Container } from "@/components/ui/Container";
import { Button } from "@/components/ui/Button";

export interface HeaderProps {
  className?: string;
}

export function Header({ className = "" }: HeaderProps) {
  return (
    <header className={`sticky top-0 z-50 bg-background border-b border-line ${className}`.trim()}>
      <Container>
        <div className="flex flex-wrap items-center justify-between py-1.5 md:py-0 md:min-h-20 gap-x-4 gap-y-1">
          <Link
            href="/"
            className="order-1 inline-flex items-center min-h-[48px] py-2 text-[17px] font-semibold tracking-tight text-ink hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 rounded-[8px] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {siteConfig.name}
          </Link>

          <nav
            aria-label="Main"
            className="order-3 md:order-2 w-full md:w-auto md:mr-auto md:ml-4 lg:ml-6 flex flex-wrap items-center gap-x-4 gap-y-1 sm:gap-x-6 border-t border-line md:border-t-0 pt-1 md:pt-0"
          >
            {siteConfig.navLinks.map((link) => {
              const href = link.href.startsWith("#") ? `/${link.href}` : link.href;
              return (
                <Link
                  key={link.href}
                  href={href}
                  className="inline-flex items-center min-h-[48px] px-2 text-[15px] font-medium text-muted hover:text-ink transition-colors rounded-[6px] whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          <div className="order-2 md:order-3 flex items-center gap-1 sm:gap-3 shrink-0">
            <Link
              href={siteConfig.authLinks?.login ?? "/login"}
              className="inline-flex items-center justify-center min-h-[48px] px-2 sm:px-3 text-[14px] sm:text-[15px] font-medium text-muted hover:text-ink transition-colors whitespace-nowrap rounded-[8px] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {siteConfig.authLabels?.login ?? "Log in"}
            </Link>
            <Button
              href={siteConfig.authLinks?.signup ?? "/signup"}
              variant="primary"
              className="whitespace-nowrap max-sm:px-3 max-sm:text-[14px]"
            >
              {siteConfig.authLabels?.signup ?? "Create account"}
            </Button>
          </div>
        </div>
      </Container>
    </header>
  );
}

export default Header;
