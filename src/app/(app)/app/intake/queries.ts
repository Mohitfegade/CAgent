import { createServerClient } from '@/lib/supabase/server';
import { checkIsDemoMode } from '@/lib/env';
import { DEMO_FIRM_ID } from '@/lib/auth/dev-mock';
import type { DocumentSource, TranscriptStatus } from '@/lib/domain/intake';
import type { Lang } from '@/lib/domain/tenancy';

export interface IntakeQueueItem {
  id: string;
  firm_id: string;
  client_id: string;
  client_name: string;
  client_gstin?: string | null;
  original_name: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  source: DocumentSource;
  status: string;
  owner_note?: string | null;
  created_at: string;
  voice_note?: {
    id: string;
    storage_path: string;
    duration_seconds?: number | null;
    transcript?: string | null;
    transcript_status: TranscriptStatus;
    language: Lang;
  } | null;
}

const DEMO_INTAKE_ITEMS: IntakeQueueItem[] = [
  {
    id: 'd1111111-0000-4000-8000-000000000001',
    firm_id: DEMO_FIRM_ID,
    client_id: 'c1111111-0000-4000-8000-000000000001',
    client_name: 'Patel Kirana & General Stores',
    client_gstin: '27AAPFU0939F1ZV',
    original_name: 'scan_cafe_nov26_01.pdf',
    storage_path: 'firms/demo/bills/scan_01.pdf',
    mime_type: 'application/pdf',
    size_bytes: 245800,
    source: 'cafe',
    status: 'uploaded',
    owner_note: 'Scanned from cyber cafe batch on 15th Nov.',
    created_at: new Date(Date.now() - 3600000 * 2).toISOString(),
    voice_note: {
      id: 'v1111111-0000-4000-8000-000000000001',
      storage_path: 'firms/demo/voice/v1.webm',
      duration_seconds: 14.5,
      transcript: 'Paid 4500 rupees cash to Sharmaji for packaging boxes on Monday.',
      transcript_status: 'completed',
      language: 'hi',
    },
  },
  {
    id: 'd1111111-0000-4000-8000-000000000002',
    firm_id: DEMO_FIRM_ID,
    client_id: 'c1111111-0000-4000-8000-000000000002',
    client_name: 'Deshmukh Hardware & Electricals',
    client_gstin: '27AABCO1234F1Z5',
    original_name: 'camera_receipt_20261117.jpg',
    storage_path: 'firms/demo/bills/cam_02.jpg',
    mime_type: 'image/jpeg',
    size_bytes: 1820400,
    source: 'camera',
    status: 'needs_review',
    owner_note: 'Bottom total is slightly torn, please check supplier GSTIN.',
    created_at: new Date(Date.now() - 3600000 * 5).toISOString(),
    voice_note: {
      id: 'v1111111-0000-4000-8000-000000000002',
      storage_path: 'firms/demo/voice/v2.webm',
      duration_seconds: 22.0,
      transcript: 'हा बिल थोडा फाटला आहे, पण माल मिळाला आहे आणि रोख दिली आहे.',
      transcript_status: 'completed',
      language: 'mr',
    },
  },
  {
    id: 'd1111111-0000-4000-8000-000000000003',
    firm_id: DEMO_FIRM_ID,
    client_id: 'c1111111-0000-4000-8000-000000000001',
    client_name: 'Patel Kirana & General Stores',
    client_gstin: '27AAPFU0939F1ZV',
    original_name: 'invoice_groceries_789.pdf',
    storage_path: 'firms/demo/bills/inv_789.pdf',
    mime_type: 'application/pdf',
    size_bytes: 512000,
    source: 'upload',
    status: 'uploaded',
    owner_note: null,
    created_at: new Date(Date.now() - 3600000 * 8).toISOString(),
    voice_note: null,
  },
];

export async function listIntakeQueue(firmId?: string): Promise<IntakeQueueItem[]> {
  if (checkIsDemoMode()) {
    return DEMO_INTAKE_ITEMS;
  }

  try {
    const supabase = await createServerClient();

    let query = supabase
      .from('documents')
      .select(`
        id,
        firm_id,
        client_id,
        original_name,
        storage_path,
        mime_type,
        size_bytes,
        source,
        status,
        owner_note,
        created_at,
        clients:client_id (
          name,
          gstin
        ),
        voice_notes (
          id,
          storage_path,
          duration_seconds,
          transcript,
          transcript_status,
          language
        )
      `)
      .is('deleted_at', null)
      .in('status', ['uploaded', 'queued', 'needs_review'])
      .order('created_at', { ascending: false });

    if (firmId) {
      query = query.eq('firm_id', firmId);
    }

    const { data, error } = await query;

    if (error || !data) {
      return [];
    }

    interface RawDocRow {
      id: string;
      firm_id: string;
      client_id: string;
      original_name: string;
      storage_path: string;
      mime_type: string;
      size_bytes: number;
      source?: DocumentSource;
      status: string;
      owner_note?: string | null;
      created_at: string;
      clients?: { name?: string; gstin?: string | null } | null;
      voice_notes?: Array<{
        id: string;
        storage_path: string;
        duration_seconds?: number | null;
        transcript?: string | null;
        transcript_status: TranscriptStatus;
        language: Lang;
      }> | null;
    }

    return (data as unknown as RawDocRow[]).map((doc) => {
      const voice = Array.isArray(doc.voice_notes) && doc.voice_notes.length > 0
        ? doc.voice_notes[0]
        : null;

      return {
        id: doc.id,
        firm_id: doc.firm_id,
        client_id: doc.client_id,
        client_name: doc.clients?.name || 'Unknown Client',
        client_gstin: doc.clients?.gstin || null,
        original_name: doc.original_name,
        storage_path: doc.storage_path,
        mime_type: doc.mime_type,
        size_bytes: Number(doc.size_bytes) || 0,
        source: (doc.source || 'upload') as DocumentSource,
        status: doc.status,
        owner_note: doc.owner_note || null,
        created_at: doc.created_at,
        voice_note: voice ? {
          id: voice.id,
          storage_path: voice.storage_path,
          duration_seconds: voice.duration_seconds ? Number(voice.duration_seconds) : null,
          transcript: voice.transcript || null,
          transcript_status: voice.transcript_status || 'pending',
          language: voice.language || 'en',
        } : null,
      };
    });
  } catch {
    return [];
  }
}
