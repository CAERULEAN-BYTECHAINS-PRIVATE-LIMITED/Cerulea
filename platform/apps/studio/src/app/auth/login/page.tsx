import { SignInScreen } from '@/components/screens';
import { sanitizeStudioRedirect } from '@/lib/safe-redirect';

export default async function LoginPage({
  searchParams,
}: {
  searchParams?: Promise<{ callbackUrl?: string; next?: string }> | { callbackUrl?: string; next?: string };
}) {
  const sp = searchParams ? await searchParams : undefined;
  const target = sanitizeStudioRedirect(sp?.next || sp?.callbackUrl, '/dashboard');
  return <SignInScreen mode="login" callbackUrl={target} />;
}
