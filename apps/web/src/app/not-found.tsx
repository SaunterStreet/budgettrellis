import PublicLayout from './(public)/layout';
import PublicNotFound from './(public)/not-found';

/** Unmatched top-level URLs do not enter the public route-group layout. */
export default function NotFound() {
  return (
    <PublicLayout>
      <PublicNotFound />
    </PublicLayout>
  );
}
