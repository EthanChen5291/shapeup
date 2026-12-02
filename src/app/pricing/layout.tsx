import type { Metadata } from 'next';
import '@/lib/preloadFraunces'; // this route opens on the display serif: fetch it early here
import { FREE_MODE } from '@/lib/freeMode';

// The page itself is a client component, so its title and description live here.
export const metadata: Metadata = {
  title: 'Pricing | ShapeUp',
  description: FREE_MODE
    ? 'ShapeUp is free right now: try as many haircuts as you like on your own 3D head.'
    : 'See yourself in the cut before you sit in the chair. Start free, then pay only for the looks you want.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
