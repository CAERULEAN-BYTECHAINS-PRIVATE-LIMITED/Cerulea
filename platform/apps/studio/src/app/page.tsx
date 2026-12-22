import { getSession } from '@/lib/auth';
import { DivisionChooserScreen, SignInScreen } from '@/components/screens';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const session = await getSession();

  if (!session?.user) {
    return <SignInScreen mode="login" callbackUrl="/" />;
  }

  return <DivisionChooserScreen />;
}
