import { redirect } from 'next/navigation';

export default function RootPage({
  searchParams,
}: {
  searchParams?: { chain?: string };
}) {
  const requested = searchParams?.chain?.trim();
  if (
    requested &&
    (requested === 'public' ||
      requested === 'private' ||
      /^dep-[a-zA-Z0-9_-]+$/.test(requested) ||
      /^cerulea_[a-zA-Z0-9_-]+$/.test(requested))
  ) {
    redirect(`/${requested}`);
  }
  redirect('/public');
}
