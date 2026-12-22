import { CheckoutScreen } from '@/components/screens';

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams?: Promise<{ plan?: string }> | { plan?: string };
}) {
  const sp = searchParams ? await searchParams : undefined;
  return <CheckoutScreen planId={sp?.plan} />;
}
