import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntakeQueueList } from '../IntakeQueueList';
import type { IntakeQueueItem } from '@/app/(app)/app/intake/queries';

describe('IntakeQueueList', () => {
  it('renders empty state when there are no items', () => {
    const html = renderToStaticMarkup(<IntakeQueueList items={[]} />);
    expect(html).toContain('Intake queue is clear');
    expect(html).toContain('All submitted paper bills, camera snapshots, and voice notes have been processed');
  });

  it('renders intake queue items with correct source badges and client information', () => {
    const mockItems: IntakeQueueItem[] = [
      {
        id: 'doc-1',
        firm_id: 'firm-1',
        client_id: 'client-1',
        client_name: 'Kirana Store Alpha',
        client_gstin: '27AAPFU0939F1ZV',
        original_name: 'receipt_cafe.pdf',
        storage_path: 'firms/1/bills/b1.pdf',
        mime_type: 'application/pdf',
        size_bytes: 204800,
        source: 'cafe',
        status: 'uploaded',
        owner_note: null,
        created_at: new Date().toISOString(),
        voice_note: null,
      },
      {
        id: 'doc-2',
        firm_id: 'firm-1',
        client_id: 'client-2',
        client_name: 'Hardware Beta',
        client_gstin: '27AABCO1234F1Z5',
        original_name: 'cam_photo.jpg',
        storage_path: 'firms/1/bills/b2.jpg',
        mime_type: 'image/jpeg',
        size_bytes: 512000,
        source: 'camera',
        status: 'uploaded',
        owner_note: 'Cash payment note',
        created_at: new Date().toISOString(),
        voice_note: {
          id: 'v-1',
          storage_path: 'firms/1/voice/v1.webm',
          duration_seconds: 12.0,
          transcript: 'Cash payment 4500 rupees',
          transcript_status: 'completed',
          language: 'hi',
        },
      },
    ];

    const html = renderToStaticMarkup(<IntakeQueueList items={mockItems} />);

    expect(html).toContain('Kirana Store Alpha');
    expect(html).toContain('Hardware Beta');
    expect(html).toContain('Cyber Cafe Scan');
    expect(html).toContain('Mobile Camera');
    expect(html).toContain('Cash payment note');
    expect(html).toContain('200.0 KB');
    expect(html).toContain('500.0 KB');

    // Verify touch targets and accessibility
    expect(html).toContain('min-h-[48px]');
    expect(html).toContain('Ask owner to resend');
    expect(html).toContain('Looks complete');
    expect(html).toContain('Not verified');
    expect(html).toContain('Voice notes are notes for humans, never used for tax math');
  });
});
