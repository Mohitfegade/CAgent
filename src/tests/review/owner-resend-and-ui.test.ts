/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { completeOwnerPhotoResend } from '@/lib/review/actions';
import { OwnerPhotoResendModal } from '@/components/portal/OwnerPhotoResendModal';
import type { SessionContext } from '@/lib/auth/types';

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

const mockRedirect = vi.fn((url: string) => {
  const error = new Error(`NEXT_REDIRECT: ${url}`) as Error & { digest?: string };
  error.digest = `NEXT_REDIRECT;replace;${url};307;;`;
  throw error;
});

vi.mock('next/navigation', () => ({
  redirect: (url: string) => mockRedirect(url),
}));

const firmId = '11111111-1111-4111-a111-111111111111';
const clientId = '22222222-2222-4222-a222-222222222222';
const ownerUserId = '99999999-9999-4999-a999-999999999999';

interface SimulatedDocument {
  id: string;
  firm_id: string;
  client_id: string;
  status: string;
  owner_note: string | null;
  extract_error: string | null;
  deleted_at: string | null;
  updated_at: string;
}

let currentSession: SessionContext | null = null;
let documentsTable: SimulatedDocument[] = [];
let directDocUpdateCalls = 0;
let forceRpcError: string | null = null;

function createMockSupabase() {
  return {
    from: vi.fn((tableName: string) => {
      const chain: any = {
        update: vi.fn((_updates: any) => {
          if (tableName === 'documents') directDocUpdateCalls += 1;
          return chain;
        }),
        eq: vi.fn(() => chain),
        is: vi.fn(() => chain),
        then: (resolve: any) => resolve({ data: null, error: null }),
      };
      return chain;
    }),
    rpc: vi.fn(async (rpcName: string, args: any) => {
      if (forceRpcError) {
        return { data: null, error: { code: 'XX000', message: forceRpcError } };
      }
      if (rpcName === 'complete_owner_photo_resend') {
        const orig = documentsTable.find(
          (d) =>
            d.id === args.p_original_document_id &&
            d.client_id === args.p_client_id &&
            d.deleted_at === null
        );
        const repl = documentsTable.find(
          (d) =>
            d.id === args.p_replacement_document_id &&
            d.client_id === args.p_client_id &&
            d.deleted_at === null
        );
        if (!orig || !repl) {
          return { data: null, error: { code: 'P0001', message: 'Document not found' } };
        }
        if (args.p_owner_note) {
          repl.owner_note = args.p_owner_note;
          repl.updated_at = new Date().toISOString();
        }
        orig.deleted_at = new Date().toISOString();
        orig.updated_at = new Date().toISOString();

        return {
          data: {
            success: true,
            original_document_id: orig.id,
            replacement_document_id: repl.id,
            owner_note: args.p_owner_note ?? null,
          },
          error: null,
        };
      }
      return { data: null, error: null };
    }),
  };
}

let mockSupabase: ReturnType<typeof createMockSupabase>;

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: vi.fn(async () => mockSupabase),
}));

vi.mock('@/lib/auth/roles', () => ({
  requireFirmRole: vi.fn(async () => {
    mockRedirect('/portal');
    throw new Error('NEXT_REDIRECT: /portal');
  }),
  requireClientAccess: vi.fn(async (requestedClientId?: string) => {
    if (!currentSession) {
      mockRedirect('/login');
      throw new Error('NEXT_REDIRECT: /login');
    }
    const client = currentSession.clients.find((c) => c.id === requestedClientId);
    if (!client) {
      mockRedirect(currentSession.home || '/no-access');
      throw new Error(`NEXT_REDIRECT: ${currentSession.home || '/no-access'}`);
    }
    return {
      ...currentSession,
      currentClient: client,
    };
  }),
}));

describe('Owner Photo Resend & Review UI Invariants (src/tests/review/owner-resend-and-ui.test.ts)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    documentsTable = [];
    directDocUpdateCalls = 0;
    forceRpcError = null;
    mockSupabase = createMockSupabase();

    currentSession = {
      user: { id: ownerUserId, email: 'owner@omsai.in' } as any,
      firm: null,
      clients: [{ id: clientId, name: 'Om Sai Retailers', role: 'owner' }],
      home: '/portal',
    };
  });

  it('links replacement document to original documentId and saves trimmed ownerNote', async () => {
    const originalId = crypto.randomUUID();
    const replacementId = crypto.randomUUID();

    documentsTable.push(
      {
        id: originalId,
        firm_id: firmId,
        client_id: clientId,
        status: 'failed',
        owner_note: 'Blurry photo, total cut off',
        extract_error: 'Blurry photo, total cut off',
        deleted_at: null,
        updated_at: new Date().toISOString(),
      },
      {
        id: replacementId,
        firm_id: firmId,
        client_id: clientId,
        status: 'queued',
        owner_note: null,
        extract_error: null,
        deleted_at: null,
        updated_at: new Date().toISOString(),
      }
    );

    const res = await completeOwnerPhotoResend({
      clientId,
      originalDocumentId: originalId,
      replacementDocumentId: replacementId,
      ownerNote: '  Attached scanned PDF with clean numbers  ',
    });

    expect(res.success).toBe(true);
    expect(res.originalDocumentId).toBe(originalId);
    expect(res.replacementDocumentId).toBe(replacementId);
    expect(res.ownerNote).toBe('Attached scanned PDF with clean numbers');

    const origInDb = documentsTable.find((d) => d.id === originalId);
    const replInDb = documentsTable.find((d) => d.id === replacementId);
    expect(origInDb!.deleted_at).not.toBeNull();
    expect(replInDb!.owner_note).toBe('Attached scanned PDF with clean numbers');
    expect(replInDb!.deleted_at).toBeNull();
  });

  it('rejects self-replacement when originalDocumentId equals replacementDocumentId', async () => {
    const docId = crypto.randomUUID();
    const res = await completeOwnerPhotoResend({
      clientId,
      originalDocumentId: docId,
      replacementDocumentId: docId,
      ownerNote: 'Resent',
    });

    expect(res.success).toBe(false);
    expect(res.error).toMatch(/differ/i);
  });

  it('denies access when owner does not have access to target clientId', async () => {
    const otherClientId = crypto.randomUUID();
    await expect(
      completeOwnerPhotoResend({
        clientId: otherClientId,
        originalDocumentId: crypto.randomUUID(),
        replacementDocumentId: crypto.randomUUID(),
        ownerNote: 'Note',
      })
    ).rejects.toThrow(/NEXT_REDIRECT/);
  });

  it('fails closed without direct table .update() fallback when RPC errors', async () => {
    forceRpcError = 'complete_owner_photo_resend failed';

    const res = await completeOwnerPhotoResend({
      clientId,
      originalDocumentId: crypto.randomUUID(),
      replacementDocumentId: crypto.randomUUID(),
      ownerNote: 'Clear photo attached',
    });

    expect(res.success).toBe(false);
    expect(res.error).toContain('complete_owner_photo_resend failed');
    expect(directDocUpdateCalls).toBe(0);
  });

  it('renders OwnerPhotoResendModal cleanly with semantic tokens and accessible dialog markup', () => {
    const html = renderToStaticMarkup(
      React.createElement(OwnerPhotoResendModal, {
        isOpen: true,
        onClose: () => {},
        documentId: '22222222-2222-4222-8222-222222222222',
        clientId,
        originalFileName: 'Torn_Bill.jpg',
        accountantNote: 'Please retake clear photo showing total.',
      })
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('Torn_Bill.jpg');
    expect(html).toContain('Please retake clear photo showing total.');
    expect(html).toContain('owner-note-input');
  });

  it('enforces single authoritative keyboard listener (in ApproveBar) and unit/version wiring in ReviewWorkspace & portal page', () => {
    const root = process.cwd();
    const reviewWorkspaceSrc = fs.readFileSync(
      path.join(root, 'src/app/(app)/app/clients/[id]/bills/[docId]/ReviewWorkspace.tsx'),
      'utf8'
    );
    const approveBarSrc = fs.readFileSync(
      path.join(root, 'src/components/review/ApproveBar.tsx'),
      'utf8'
    );
    const portalBillsSrc = fs.readFileSync(
      path.join(root, 'src/app/(portal)/portal/bills/page.tsx'),
      'utf8'
    );
    const resendModalSrc = fs.readFileSync(
      path.join(root, 'src/components/portal/OwnerPhotoResendModal.tsx'),
      'utf8'
    );

    // ReviewWorkspace must NOT attach its own duplicate window keydown listener
    expect(reviewWorkspaceSrc).not.toMatch(/addEventListener\(\s*['"]keydown['"]/);
    // ApproveBar holds the single authoritative keydown listener
    expect(approveBarSrc).toMatch(/addEventListener\(\s*['"]keydown['"]/);
    // ReviewWorkspace passes version to reject(...) and preserves line unit
    expect(reviewWorkspaceSrc).toMatch(/reject\(\s*invoice\.id\s*,\s*reason\s*,\s*version\s*\)/);
    expect(reviewWorkspaceSrc).toMatch(/unit:\s*l\.unit/);
    // OwnerPhotoResendModal wires documentId and ownerNote into resend completion
    expect(resendModalSrc).toContain('originalDocumentId: documentId');
    expect(resendModalSrc).toContain('ownerNote:');
    // Portal page wires completeOwnerPhotoResend and restricts docNotesMap to failed status
    expect(portalBillsSrc).toContain('onCompleteResend={completeOwnerPhotoResend}');
    expect(portalBillsSrc).toMatch(/d\.status\s*===\s*['"]failed['"]/);
  });
});
