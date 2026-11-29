import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AgentTrace } from '../AgentTrace';
import type { CaseEventTraceItem } from '@/lib/cases/types';

describe('components/cases/AgentTrace', () => {
  const sampleEvents: CaseEventTraceItem[] = [
    {
      id: 'e1',
      caseId: 'case-1',
      actorKind: 'code',
      actorId: null,
      action: 'case_opened_from_run',
      detail: { items_grouped: 3 },
      createdAt: '2026-11-12T10:00:00.000Z',
    },
    {
      id: 'e2',
      caseId: 'case-1',
      actorKind: 'human',
      actorId: 'usr-1',
      action: 'draft_approved',
      detail: { note: 'Verified by accountant', payload_hash: '1234567890abcdef' },
      createdAt: '2026-11-12T10:30:00.000Z',
    },
  ];

  it('renders pause banner when draft requires approval', () => {
    const html = renderToStaticMarkup(
      <AgentTrace
        events={sampleEvents}
        currentState="open"
        latestDraftStatus="draft_requires_approval"
      />
    );

    expect(html).toContain('PAUSED:');
    expect(html).toContain('Awaiting human review and cryptographic approval');
    expect(html).toContain('Case Opened from Reconciliation');
    expect(html).toContain('Draft Approved by Accountant');
    expect(html).toContain('Deterministic Code');
    expect(html).toContain('Human Action');
  });

  it('renders awaiting_supplier pause state with scheduled date', () => {
    const html = renderToStaticMarkup(
      <AgentTrace
        events={sampleEvents}
        currentState="awaiting_supplier"
        nextActionAt="2026-11-15T10:00:00.000Z"
      />
    );

    expect(html).toContain('Awaiting supplier response');
    expect(html).toContain('Follow-up action scheduled for');
  });

  it('renders resolved status banner', () => {
    const html = renderToStaticMarkup(
      <AgentTrace events={sampleEvents} currentState="resolved" />
    );

    expect(html).toContain('COMPLETED:');
    expect(html).toContain('Case marked as resolved');
  });

  it('renders empty trace placeholder when events are empty', () => {
    const html = renderToStaticMarkup(
      <AgentTrace events={[]} currentState="open" />
    );

    expect(html).toContain('No trace events recorded yet');
  });
});
