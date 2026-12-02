import { notFound } from 'next/navigation';
import BurstLab from './BurstLab';

// Dev-only: the how-it-works finale's burst and streamers in every way of drawing and moving them
// (components/HowItWorksReel: ReelBurst, lib/burstMotion), side by side, to choose from. Not part of the product.
export default function BurstLabPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <BurstLab />;
}
