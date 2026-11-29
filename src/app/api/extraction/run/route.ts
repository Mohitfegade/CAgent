import { createHash, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { runExtractionBatch } from '@/server/extraction/worker';

function secretsMatch(provided: string, expected: string): boolean {
  const providedDigest = createHash('sha256').update(provided, 'utf8').digest();
  const expectedDigest = createHash('sha256').update(expected, 'utf8').digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

/**
 * Trigger route for extraction worker cron / webhook invocations.
 *
 * Authentication:
 * Requires `CRON_SECRET` to be configured AND a matching secret in either
 * `x-cron-secret: <CRON_SECRET>` or `Authorization: Bearer <CRON_SECRET>`
 * across all environments (development, test, and production).
 */
export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim() ?? '';

  if (!cronSecret) {
    return NextResponse.json(
      { error: 'Unauthorized: Invalid or missing cron secret' },
      { status: 401 }
    );
  }

  const headerSecret = req.headers.get('x-cron-secret')?.trim() || null;
  const authHeader = req.headers.get('authorization');
  const bearerMatch = authHeader?.match(/^Bearer\s+(.+)$/i);
  const bearerSecret = bearerMatch ? bearerMatch[1].trim() : null;

  const providedSecret = headerSecret || bearerSecret;

  if (!providedSecret || !secretsMatch(providedSecret, cronSecret)) {
    return NextResponse.json(
      { error: 'Unauthorized: Invalid or missing cron secret' },
      { status: 401 }
    );
  }

  try {
    const result = await runExtractionBatch();

    return NextResponse.json(
      {
        processed: result.processed,
        succeeded: result.succeeded,
        failed: result.failed,
        results: result.results,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error(
      '[api/extraction/run] Extraction worker batch execution failed:',
      err instanceof Error ? err.message : String(err)
    );

    return NextResponse.json(
      { error: 'Extraction worker execution encountered an internal error' },
      { status: 500 }
    );
  }
}
