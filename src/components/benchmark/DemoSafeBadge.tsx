import React from 'react';
import { isDemoSafeModeActive } from '@/lib/env';

export interface DemoSafeBadgeProps {
  /**
   * Explicit override for active state (defaults to dynamic evaluation of isDemoSafeModeActive()).
   */
  isActive?: boolean;
  className?: string;
}

/**
 * DemoSafeBadge renders a visible indicator when DEMO_SAFE mode is active.
 * Styled with amber tokens and includes accessible ARIA markup.
 */
export function DemoSafeBadge({ isActive, className = '' }: DemoSafeBadgeProps) {
  let active = isActive;
  if (active === undefined) {
    try {
      active = isDemoSafeModeActive();
    } catch {
      active = false;
    }
  }

  if (!active) {
    return null;
  }

  return (
    <span
      role="status"
      aria-label="Demo safe mode active"
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 ${className}`.trim()}
    >
      Demo safe mode
    </span>
  );
}

export default DemoSafeBadge;
