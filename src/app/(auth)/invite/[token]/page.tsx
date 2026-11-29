import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Database } from '@/lib/database.types';
import { siteConfig } from '@/config/site';
import { Button } from '@/components/ui/Button';
import { sendInviteOtpAction, verifyAndAcceptInviteAction } from './actions';
import { isValidInviteToken } from '@/lib/auth/invite-token';

export const metadata: Metadata = {
  title: 'Accept Invitation',
};

export const instant = false;

interface InvitePageProps {
  params: Promise<{ token: string }>;
  searchParams?: Promise<{
    step?: string;
    email?: string;
    error?: string;
    message?: string;
  }>;
}

interface InviteRecord {
  firm_name?: string;
  firm?: string;
  accounting_firm_name?: string;
  business_name?: string;
  client_name?: string;
  trade_name?: string;
  legal_name?: string;
  accepted_at?: string | null;
  status?: string | null;
}

const UNUSABLE_INVITE_STATUSES = new Set([
  'accepted',
  'used',
  'claimed',
  'completed',
  'expired',
  'revoked',
  'cancelled',
  'invalid',
]);

function renderStatusCard(options: {
  title: string;
  description: string;
  retryHref?: string;
}) {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-6 bg-background">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <Link
            href="/"
            className="inline-flex items-center min-h-[48px] py-2 text-2xl font-bold tracking-tight text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-[4px]"
          >
            {siteConfig.name}
          </Link>
        </div>

        <div className="w-full rounded-[12px] border border-line bg-surface p-6 sm:p-8 text-center">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            {options.title}
          </h1>
          <p className="mt-4 text-[17px] text-muted leading-relaxed">
            {options.description}
          </p>
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
            {options.retryHref ? (
              <Button
                href={options.retryHref}
                variant="primary"
                className="w-full sm:w-auto"
              >
                Try again
              </Button>
            ) : null}
            <Button
              href="/login"
              variant={options.retryHref ? 'secondary' : 'primary'}
              className="w-full sm:w-auto"
            >
              Go to login
            </Button>
          </div>
        </div>
      </div>
    </main>
  );
}

export default async function InvitePage({ params, searchParams }: InvitePageProps) {
  const { token } = await params;

  if (!isValidInviteToken(token)) {
    return renderStatusCard({
      title: 'Invitation not found or expired',
      description:
        'This invitation link is invalid or has expired. Please ask your accountant to send a new invite link.',
    });
  }

  const cleanToken = token.toLowerCase();
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const currentEmail =
    typeof resolvedSearchParams.email === 'string'
      ? resolvedSearchParams.email.trim().toLowerCase()
      : '';
  const currentStep =
    resolvedSearchParams.step === '2' && currentEmail ? '2' : '1';
  const errorMessage =
    typeof resolvedSearchParams.error === 'string'
      ? resolvedSearchParams.error.trim()
      : '';
  const successMessage =
    typeof resolvedSearchParams.message === 'string' &&
    resolvedSearchParams.message.trim()
      ? resolvedSearchParams.message.trim()
      : 'We sent a 6-digit code to your email.';

  await connection();

  let invite: InviteRecord | null = null;
  let hasLookupError = false;

  try {
    const adminClient = createAdminClient<Database>();
    const { data, error: rpcError } = await adminClient.rpc(
      'peek_client_invite',
      { p_token: cleanToken }
    );

    if (rpcError) {
      hasLookupError = true;
    } else {
      const inviteData = data as unknown;
      const candidate = (
        Array.isArray(inviteData)
          ? (inviteData.length > 0 ? inviteData[0] : null)
          : inviteData
      ) as InviteRecord | null;

      if (
        candidate &&
        typeof candidate === 'object' &&
        Object.keys(candidate).length > 0 &&
        !candidate.accepted_at &&
        !(
          typeof candidate.status === 'string' &&
          UNUSABLE_INVITE_STATUSES.has(candidate.status.trim().toLowerCase())
        )
      ) {
        invite = candidate;
      }
    }
  } catch {
    hasLookupError = true;
  }

  if (hasLookupError) {
    return renderStatusCard({
      title: 'Could not open this invitation',
      description:
        'We could not check your invitation link right now. Please try again in a moment, or ask your accountant for help.',
      retryHref: `/invite/${cleanToken}`,
    });
  }

  if (!invite) {
    return renderStatusCard({
      title: 'Invitation not found or expired',
      description:
        'This invitation link is invalid or has expired. Please ask your accountant to send a new invite link.',
    });
  }

  const firmName =
    invite.firm_name ||
    invite.firm ||
    invite.accounting_firm_name ||
    'Your accountant';

  const businessName =
    invite.business_name ||
    invite.client_name ||
    invite.trade_name ||
    invite.legal_name ||
    'your business';

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-6 bg-background">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <Link
            href="/"
            className="inline-flex items-center min-h-[48px] py-2 text-2xl font-bold tracking-tight text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-[4px]"
          >
            {siteConfig.name}
          </Link>
        </div>

        <div className="w-full rounded-[12px] border border-line bg-surface p-6 sm:p-8 text-center">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            {firmName} has invited you to share bills for {businessName}
          </h1>
          <p className="mt-4 text-[17px] text-muted leading-relaxed">
            {currentStep === '2'
              ? 'Enter the 6-digit code sent to your email to open your portal.'
              : 'Enter your email to receive a 6-digit sign-in code and access your portal.'}
          </p>

          {errorMessage && (
            <div
              role="alert"
              className="mt-6 p-4 rounded-[8px] border border-line bg-background text-ink text-left text-sm font-medium"
            >
              {errorMessage}
            </div>
          )}

          {currentStep === '1' ? (
            <div id="step-1">
              <form action={sendInviteOtpAction} className="mt-6 flex flex-col gap-4 text-left">
                <input type="hidden" name="token" value={cleanToken} />
                <div>
                  <label htmlFor="email" className="block text-sm font-semibold text-ink mb-2">
                    Email address
                  </label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    defaultValue={currentEmail}
                    placeholder="owner@shopname.in"
                    className="w-full min-h-[48px] px-4 py-3 rounded-[8px] border border-line bg-background text-ink placeholder:text-muted text-[16px] focus:outline-none focus:ring-2 focus:ring-accent focus:border-accent"
                  />
                </div>
                <Button type="submit" variant="primary" className="w-full">
                  Send code
                </Button>
              </form>
            </div>
          ) : (
            <div id="step-2">
              <div
                role="status"
                className="mt-6 p-4 rounded-[8px] border border-line bg-background text-left text-sm text-muted"
              >
                {successMessage}
                <span className="block mt-1 font-medium text-ink">
                  Sent to {currentEmail}
                </span>
              </div>

              <form action={verifyAndAcceptInviteAction} className="mt-4 flex flex-col gap-4 text-left">
                <input type="hidden" name="token" value={cleanToken} />
                <input type="hidden" name="email" value={currentEmail} />
                <div>
                  <label htmlFor="otp" className="block text-sm font-semibold text-ink mb-2">
                    6-digit code
                  </label>
                  <input
                    id="otp"
                    name="otp"
                    type="text"
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    placeholder="••••••"
                    className="w-full min-h-[48px] px-4 py-3 rounded-[8px] border border-line bg-background text-ink placeholder:text-muted text-[16px] tracking-widest text-center font-mono focus:outline-none focus:ring-2 focus:ring-accent focus:border-accent"
                  />
                </div>
                <Button type="submit" variant="primary" className="w-full">
                  Verify &amp; Accept Invite
                </Button>
                <div className="text-center mt-2">
                  <Link
                    href={`/invite/${cleanToken}`}
                    className="inline-flex items-center justify-center min-h-[48px] px-4 text-sm font-medium text-muted hover:text-ink transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-[8px]"
                  >
                    Use a different email
                  </Link>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
