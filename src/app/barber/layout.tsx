import type { Metadata } from 'next';
import '@/lib/preloadFraunces'; // this route opens on the display serif: fetch it early here
import { NO_INDEX } from '@/lib/site';

// The page itself is a client component, so its title and its place outside search results live here.
export const metadata: Metadata = {
  title: 'Barber dashboard | ShapeUp',
  robots: NO_INDEX,
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
