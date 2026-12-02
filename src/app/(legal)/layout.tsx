import '@/lib/preloadFraunces'; // (the old shell's serif; the new one does not use it: goes with src/lib/site.test.ts's list)
import './legal.css';

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return children;
}
