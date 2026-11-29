import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DemoSafeBadge } from '../DemoSafeBadge';

describe('components/benchmark/DemoSafeBadge', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('renders "Demo safe mode" badge when DEMO_SAFE is active in env', () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'development';
    process.env.DEMO_SAFE = 'true';

    const html = renderToStaticMarkup(<DemoSafeBadge />);

    expect(html).toContain('Demo safe mode');
    expect(html).toContain('bg-amber-100');
    expect(html).toContain('text-amber-800');
    expect(html).toContain('dark:bg-amber-950/60');
    expect(html).toContain('dark:text-amber-300');
    expect(html).toContain('border-amber-300');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-label="Demo safe mode active"');
  });

  it('renders nothing when DEMO_SAFE is not active in env', () => {
    delete process.env.DEMO_SAFE;

    const html = renderToStaticMarkup(<DemoSafeBadge />);
    expect(html).toBe('');
  });

  it('renders badge when explicit isActive prop is true', () => {
    delete process.env.DEMO_SAFE;

    const html = renderToStaticMarkup(<DemoSafeBadge isActive={true} />);
    expect(html).toContain('Demo safe mode');
  });

  it('renders nothing when explicit isActive prop is false', () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'development';
    process.env.DEMO_SAFE = 'true';

    const html = renderToStaticMarkup(<DemoSafeBadge isActive={false} />);
    expect(html).toBe('');
  });
});
