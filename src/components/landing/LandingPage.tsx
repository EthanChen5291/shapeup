'use client';

import { useState, useEffect, useCallback, useRef, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { useUser } from '@clerk/nextjs';
import { useQuery } from 'convex/react';
import { api } from '@convex/_generated/api';
import Image from 'next/image';
import Link from 'next/link';
import { BarberMascot, BouncyButton, Reveal } from '@/components/shared/AppUI';
import SignUpWidget from '@/components/shared/SignUpWidget';
import HeroTurntable from '@/components/landing/HeroTurntable';
import { heroLabView, useHeroLabChoice } from '@/components/landing/HeroLab';
import ProblemStory from '@/components/landing/ProblemStory';
import type { LaneLine, StatText } from '@/components/landing/StatLane';
import type { ThreadRule } from '@/components/landing/ProblemStory';
import HowItWorksReel, { type ReelStyle } from '@/components/landing/HowItWorksReel';
import { glideTo } from '@/lib/landing/glideTo';
import HowItWorksSend from '@/components/landing/HowItWorksSend';
import type { ReelMotion } from '@/lib/landing/demoScript';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { useKeepScrollAcrossBreakpoint } from '@/hooks/useKeepScrollAcrossBreakpoint';
import { useRestoreScroll } from '@/hooks/useRestoreScroll';
import { Wordmark } from '@/components/shared/Wordmark';
import { useInMiddleOfWindow } from '@/hooks/useInMiddleOfWindow';
import { useT } from '@/lib/i18n';
import { heroBlobRadius, withinHeadRadius } from '@/lib/landing/headHitArea';
import { FACE1_IDLE_VID, FACE1_MESSAGES, FACE1_REPLIES, FACE1_SELFIE, FACE1_VIDS, holdsMoment } from '@/data/landingSteps';
import { startCheckout } from '@/lib/checkout';
import { FREE_MODE } from '@/lib/freeMode';
import { startMutedAutoplay } from '@/lib/landing/mutedAutoplay';
import { useNearViewport } from '@/hooks/useVideoArming';

/* ─────────────── Step 3 clip swiper + Show Barber Demo ─────────────── */
/* The guy, his requests and his clips: src/data/landingSteps.ts. */
// The clips carry the blob's own paper behind the head. A browser may still show video a shade
// off from the picture of the blob around it, so the clip's four edges fade out: a shade's
// difference then has no line to show up on.
const CLIP_SOFT_EDGE = 'linear-gradient(to right, transparent, #000 8%, #000 92%, transparent), linear-gradient(to bottom, transparent 2%, #000 9%, #000 91%, transparent)';

function Face1VideoSwiper({
  scrollRef,
  onActiveChange,
  externalIdx,
  disableInteraction,
}: {
  scrollRef?: React.MutableRefObject<{ goNext: () => void; goPrev: () => void } | null>;
  onActiveChange?: (idx: number) => void;
  externalIdx?: number;
  disableInteraction?: boolean;
}) {
  // The clip on screen: -1 is the idle one (his own hair), which plays until the first message is sent.
  const [shownIdx, setShownIdx] = useState(-1);
  const startedRef = useRef(false);
  const switchSeq = useRef(0);
  const idleVideoRef = useRef<HTMLVideoElement | null>(null);
  const cancelIdleAutoplayRef = useRef<(() => void) | null>(null);
  const activeRef = useRef(0);
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);
  const bounceDivRef = useRef<HTMLDivElement>(null);
  const touchStartY = useRef(0);
  const wheelLock = useRef(false);
  const onActiveChangeRef = useRef(onActiveChange);
  useEffect(() => { onActiveChangeRef.current = onActiveChange; }, [onActiveChange]);
  // Below the fold: nothing downloads until the section is within ~1200px of
  // the viewport, then every clip loads, well before the first message is sent.
  const near = useNearViewport(containerRef, '1200px');

  // Every clip turns on the same schedule, so a swap carries the turn across: this clip stops,
  // the next one moves to the same moment, and it is shown once it is there (a frame or two
  // later), so the head never jumps to another angle.
  const switchTo = useCallback((newIdx: number, from?: HTMLVideoElement | null) => {
    const cur = from ?? videoRefs.current[activeRef.current];
    const next = videoRefs.current[newIdx];
    const seq = ++switchSeq.current;
    activeRef.current = newIdx;
    onActiveChangeRef.current?.(newIdx);

    const el = bounceDivRef.current;
    if (el) {
      el.style.animation = 'none';
      void el.offsetHeight; // force reflow to restart animation
      el.style.animation = 'face2-bounce 500ms cubic-bezier(0.34, 1.56, 0.64, 1) both';
    }

    if (cur && cur !== next) cur.pause();
    const reveal = () => {
      if (seq !== switchSeq.current) return; // a later swap took over
      setShownIdx(newIdx);
      next?.play().catch(() => {});
    };
    if (!next || !cur || cur === next || !holdsMoment(next.buffered, cur.currentTime)) { reveal(); return; }
    next.currentTime = cur.currentTime;
    if (!next.seeking) { reveal(); return; }
    // Keyframes are 0.2 s apart, so this is quick; the timer covers a browser that never reports it.
    const timer = setTimeout(reveal, 250);
    next.addEventListener('seeked', () => { clearTimeout(timer); reveal(); }, { once: true });
  }, []);

  const goNext = useCallback(() => switchTo((activeRef.current + 1) % FACE1_VIDS.length), [switchTo]);
  const goPrev = useCallback(() => switchTo((activeRef.current - 1 + FACE1_VIDS.length) % FACE1_VIDS.length), [switchTo]);

  useEffect(() => {
    if (scrollRef) scrollRef.current = { goNext, goPrev };
  }, [scrollRef, goNext, goPrev]);

  useEffect(() => {
    if (externalIdx === undefined) return;
    const firstStart = !startedRef.current;
    if (firstStart) {
      startedRef.current = true;
      cancelIdleAutoplayRef.current?.();
    }
    // On the very first send (index 0) the active index already matches, so
    // force the switch: it takes over from the idle clip, mid-turn.
    if (firstStart || externalIdx !== activeRef.current) {
      switchTo(externalIdx, firstStart ? idleVideoRef.current : undefined);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalIdx]);

  useEffect(() => {
    if (disableInteraction) return;
    const el = containerRef.current;
    if (!el) return;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    const handler = (e: WheelEvent) => {
      // Only over the head itself; elsewhere let the page scroll.
      const box = el.getBoundingClientRect();
      if (!withinHeadRadius(e.clientX, e.clientY, box, heroBlobRadius(box))) return;
      e.preventDefault();
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => { wheelLock.current = false; idleTimer = null; }, 80);
      if (wheelLock.current) return;
      if (Math.abs(e.deltaY) < 5) return;
      wheelLock.current = true;
      if (e.deltaY > 0) goNext();
      else goPrev();
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => { el.removeEventListener('wheel', handler); if (idleTimer) clearTimeout(idleTimer); };
  }, [disableInteraction, goNext, goPrev]);

  const touchOnHead = useRef(false);
  const onTouchStart = useCallback((e: React.TouchEvent) => {
    if (disableInteraction) return;
    const box = e.currentTarget.getBoundingClientRect();
    const t0 = e.touches[0];
    touchOnHead.current = withinHeadRadius(t0.clientX, t0.clientY, box, heroBlobRadius(box));
    touchStartY.current = t0.clientY;
  }, [disableInteraction]);
  const onTouchEnd = useCallback((e: React.TouchEvent) => {
    if (disableInteraction || !touchOnHead.current) return;
    const delta = touchStartY.current - e.changedTouches[0].clientY;
    if (delta > 40) goNext();
    else if (delta < -40) goPrev();
  }, [disableInteraction, goNext, goPrev]);

  // Speed curve is baked into the video — just play at 1×. The idle video shows
  // first (before any message is sent); message videos take over after.
  useEffect(() => {
    const vid = idleVideoRef.current;
    if (!vid) return;
    const cancel = startMutedAutoplay(vid);
    cancelIdleAutoplayRef.current = cancel;
    return cancel;
  }, []);

  // A clip that has never played is slow to start: the browser only then sets up its decoder
  // (and may only then fetch the file), so the first swap to each cut used to hang for a moment
  // while later ones did not. Once the clips are in reach, each is played for an instant, hidden,
  // one after another in the order send goes through them, so every swap is a warm one.
  useEffect(() => {
    if (!near) return;
    let cancelled = false;
    (async () => {
      for (let i = 0; i < FACE1_VIDS.length && !cancelled; i++) {
        const v = videoRefs.current[i];
        if (!v || v.played.length) continue;
        v.muted = true;
        try { await v.play(); } catch { continue; } // refused (e.g. Low Power Mode): it starts cold, as before
        // Until it has moved past its first frame; the timer covers a clip that never does.
        await new Promise<void>((done) => {
          const timer = setTimeout(done, 400);
          const moved = () => {
            if (v.currentTime > 0) { clearTimeout(timer); done(); }
            else if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(moved);
          };
          moved();
        });
        // Unless a message made it the clip on screen in the meantime.
        if (!(startedRef.current && activeRef.current === i)) v.pause();
      }
    })();
    return () => { cancelled = true; };
  }, [near]);

  return (
    <div
      ref={containerRef}
      style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 2 }}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <div style={{
        position: 'absolute', inset: 0,
        clipPath: 'inset(10% 0 0 0)',
        WebkitMaskImage: 'url(/blob.webp)',
        WebkitMaskSize: '100% 100%',
        WebkitMaskRepeat: 'no-repeat',
        maskImage: 'url(/blob.webp)',
        maskSize: '100% 100%',
        maskRepeat: 'no-repeat',
        pointerEvents: 'none',
      } as React.CSSProperties}>
        <div ref={bounceDivRef} style={{
          position: 'absolute', inset: 0, transform: 'scale(0.85)', transformOrigin: 'center center',
          maskImage: CLIP_SOFT_EDGE, WebkitMaskImage: CLIP_SOFT_EDGE, maskComposite: 'intersect', WebkitMaskComposite: 'source-in',
        } as React.CSSProperties}>
          {/* Idle video — plays before the first message is sent */}
          <video
            key={FACE1_IDLE_VID}
            ref={idleVideoRef}
            src={near ? FACE1_IDLE_VID : undefined}
            autoPlay muted playsInline loop preload="auto"
            className="decorative-video"
            style={{
              position: 'absolute', top: 0, left: 0,
              width: '100%', height: '100%',
              objectFit: 'cover',
              opacity: shownIdx < 0 ? 1 : 0,
              transition: 'opacity 60ms ease',
            }}
          />
          {FACE1_VIDS.map((src, i) => (
            <video
              key={src}
              ref={el => { videoRefs.current[i] = el; }}
              src={near ? src : undefined}
              muted playsInline loop preload="auto"
              className="decorative-video"
              style={{
                position: 'absolute', top: 0, left: 0,
                width: '100%', height: '100%',
                objectFit: 'cover',
                opacity: i === shownIdx ? 1 : 0,
                transition: 'opacity 60ms ease',
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/* brand colors for the describe phone */
const PHONE_TOMATO = '#D94E3A';
const PHONE_CREAM  = '#F5F1EA';
const PHONE_INK    = '#2a201a';

type DescribeChatMsg = { id: number; text: string; isNew: boolean; from?: 'user' | 'barber'; disintegrating?: boolean; disintegrateDelay?: number };

function DescribeMsgBubble({ msg }: { msg: DescribeChatMsg }) {
  const isBarber = msg.from === 'barber';
  const [showText, setShowText] = useState(!msg.isNew);

  useEffect(() => {
    if (!msg.isNew) {
      // Message was superseded — resolve any pending loading state immediately
      setShowText(true);
      return;
    }
    // The barber "thinks" a beat longer than the user types
    const t = setTimeout(() => setShowText(true), isBarber ? 720 : 300);
    return () => clearTimeout(t);
  }, [msg.isNew, isBarber]);

  const bg = isBarber ? PHONE_INK : PHONE_CREAM;
  const fg = isBarber ? PHONE_CREAM : PHONE_INK;

  return (
    <div
      style={{
        position: 'relative',
        alignSelf: isBarber ? 'flex-start' : 'flex-end',
        maxWidth: '86%',
        background: bg,
        color: fg,
        borderRadius: showText
          ? (isBarber ? '18px 18px 18px 4px' : '18px 18px 4px 18px')
          : '18px',
        padding: showText ? '8px 12px' : '8px 13px',
        fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", Arial, sans-serif',
        fontSize: 14, fontWeight: 400, lineHeight: 1.35, letterSpacing: '-0.01em',
        boxShadow: isBarber ? '0 2px 10px rgba(40,12,6,0.32)' : '0 2px 10px rgba(80,20,10,0.14)',
        transition: 'border-radius 0.18s ease',
        animationName: msg.disintegrating ? 'msg-disintegrate' : msg.isNew ? 'msg-enter' : undefined,
        animationDuration: msg.disintegrating ? '0.5s' : '0.4s',
        animationDelay: msg.disintegrating ? `${msg.disintegrateDelay ?? 0}ms` : undefined,
        animationFillMode: 'both',
        animationTimingFunction: msg.disintegrating ? 'ease-in' : 'cubic-bezier(0.34,1.2,0.64,1)',
      }}
    >
      {!showText ? (
        <div style={{ display: 'flex', gap: 4, alignItems: 'center', height: 16 }}>
          {[0, 1, 2].map(i => (
            <div key={i} style={{
              width: 6, height: 6, borderRadius: '50%',
              background: fg, opacity: 0.45,
              animationName: 'imessage-dot',
              animationDuration: '1s',
              animationTimingFunction: 'ease-in-out',
              animationIterationCount: 'infinite',
              animationDelay: `${i * 0.18}s`,
            }} />
          ))}
        </div>
      ) : (
        <span style={{ animationName: 'imessage-text-in', animationDuration: '0.18s', animationFillMode: 'both' }}>
          {msg.text}
        </span>
      )}
      {showText && (
        <svg
          style={{
            position: 'absolute', bottom: 0, display: 'block',
            ...(isBarber ? { left: -8, transform: 'scaleX(-1)' } : { right: -8 }),
          }}
          width="12" height="11" viewBox="0 0 12 11"
        >
          <path d="M 0 0 Q 4 0 7 3 Q 10 6 12 11 Q 5 9 2 5 Q 0 3 0 0 Z" fill={bg} />
        </svg>
      )}
    </div>
  );
}

/* ─────────────── Describe Phone Demo (interactive, branded) ─────────────── */
/** How long the send button's "this works, try it" moment lasts (ms): long enough to grow, be seen, and no longer. */
const SEND_SPOTLIGHT_MS = 950;
/**
 * The send button's edge in px: at rest, hovered, and in its spotlight (the hover look, 30% larger).
 * These are real sizes, not a scale(): the circle, ring and arrow are redrawn at each size, so
 * the button stays sharp however large it is.
 */
const SEND_SIZE = 44;
const SEND_HOVER_SIZE = Math.round(SEND_SIZE * 1.28);
const SEND_SPOT_SIZE = Math.round(SEND_HOVER_SIZE * 1.3);
const SEND_GROW = '420ms cubic-bezier(0.34, 1.56, 0.64, 1)';

function DescribePhoneDemo({ onSend, spotlight = false }: { onSend?: (videoIdx: number) => void; spotlight?: boolean }) {
  const t = useT();
  const [msgs, setMsgs] = useState<DescribeChatMsg[]>([]);
  const [curIdx, setCurIdx] = useState(0);
  const idRef = useRef(0);
  const curIdxRef = useRef(0);
  const onSendRef = useRef(onSend);
  useEffect(() => { onSendRef.current = onSend; }, [onSend]);

  const chatAreaRef = useRef<HTMLDivElement>(null);
  const msgListRef = useRef<HTMLDivElement>(null);
  const lerpActiveRef = useRef(false);
  const pendingTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const scrollRef = useRef({ y: 0, yTarget: 0 });

  const inactivityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPending = useCallback(() => {
    pendingTimers.current.forEach(clearTimeout);
    pendingTimers.current = [];
  }, []);

  // rAF lerp: smoothly scrolls msgListRef to follow new messages at the bottom.
  // It stops once it has arrived (no frame loop burning while idle or off-screen)
  // and kickLerp() restarts it whenever the target or position changes.
  const kickLerpRef = useRef<() => void>(() => {});
  useEffect(() => {
    const s = scrollRef.current;
    let rafId = 0;
    const loop = () => {
      s.y += (s.yTarget - s.y) * 0.075;
      if (Math.abs(s.yTarget - s.y) < 0.05) s.y = s.yTarget;
      if (msgListRef.current) {
        msgListRef.current.style.transform = `translateY(${s.y.toFixed(2)}px)`;
      }
      rafId = s.y === s.yTarget ? 0 : requestAnimationFrame(loop);
    };
    kickLerpRef.current = () => { if (!rafId) rafId = requestAnimationFrame(loop); };
    kickLerpRef.current();
    return () => { cancelAnimationFrame(rafId); rafId = 0; kickLerpRef.current = () => {}; };
  }, []);

  // On first message of each cycle: snap to near-bottom so it enters from below
  useEffect(() => {
    if (msgs.length !== 1 || lerpActiveRef.current) return;
    lerpActiveRef.current = true;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!chatAreaRef.current || !msgListRef.current) return;
        const outerH = chatAreaRef.current.clientHeight;
        const innerH = msgListRef.current.offsetHeight;
        const offset = Math.max(0, outerH - 16 - innerH - 6);
        scrollRef.current.y = offset;
        scrollRef.current.yTarget = 0;
        kickLerpRef.current();
      });
    });
  }, [msgs]);

  // Keep scroll target updated so newest messages stay visible at the bottom
  useEffect(() => {
    requestAnimationFrame(() => {
      if (!chatAreaRef.current || !msgListRef.current) return;
      const outerH = chatAreaRef.current.clientHeight;
      const innerH = msgListRef.current.offsetHeight;
      const overflow = innerH + 16 - outerH;
      scrollRef.current.yTarget = overflow > 0 ? -overflow : scrollRef.current.yTarget;
      kickLerpRef.current();
    });
  }, [msgs]);

  const triggerInactivityReset = useCallback(() => {
    clearPending();
    setMsgs(prev => prev.map((m, i) => ({ ...m, isNew: false, disintegrating: true, disintegrateDelay: i * 60 })));
    scrollRef.current.yTarget = 0;
    kickLerpRef.current();
    const t = setTimeout(() => {
      lerpActiveRef.current = false;
      idRef.current = 0;
      curIdxRef.current = 0;
      setCurIdx(0);
      setMsgs([]);
    }, 600);
    pendingTimers.current.push(t);
  }, [clearPending]);

  const handleSend = useCallback(() => {
    setSendBouncing(false);
    requestAnimationFrame(() => setSendBouncing(true));
    setTimeout(() => setSendBouncing(false), 500);

    // Reset inactivity timer — fade+reset fires 15s after the last send
    if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    inactivityTimerRef.current = setTimeout(() => triggerInactivityReset(), 15000);

    const idx = curIdxRef.current;
    const text = FACE1_MESSAGES[idx];
    const next = (idx + 1) % FACE1_MESSAGES.length;
    curIdxRef.current = next;
    setCurIdx(next);
    onSendRef.current?.(idx);

    const newMsg: DescribeChatMsg = { id: idRef.current++, text, isNew: true };
    setMsgs(prev => [newMsg, ...prev.map(m => ({ ...m, isNew: false }))]);

    // The barber replies a beat later — every sent message gets its own reply
    const t = setTimeout(() => {
      setMsgs(prev => [
        { id: idRef.current++, text: FACE1_REPLIES[idx], isNew: true, from: 'barber' as const },
        ...prev.map(m => ({ ...m, isNew: false })),
      ]);
    }, 600);
    pendingTimers.current.push(t);
  }, [clearPending, triggerInactivityReset]);

  // Clear all pending timers if the demo unmounts mid-conversation
  useEffect(() => () => {
    clearPending();
    if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
  }, [clearPending]);

  const [sendBouncing, setSendBouncing] = useState(false);
  const [sendHovered, setSendHovered] = useState(false);
  // Once the card has powered on (`spotlight`), and as soon as the send button is on screen, it
  // does its hover, only larger, holds it, and settles back: it is live.
  const sendBtnRef = useRef<HTMLButtonElement>(null);
  const [sendSpot, setSendSpot] = useState(false);
  useEffect(() => {
    const btn = sendBtnRef.current;
    if (!spotlight || !btn || typeof IntersectionObserver === 'undefined') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      setSendSpot(true);
      timer = setTimeout(() => setSendSpot(false), SEND_SPOTLIGHT_MS);
    }, { threshold: 0.9 });
    io.observe(btn);
    return () => { io.disconnect(); clearTimeout(timer); };
  }, [spotlight]);
  const sendLit = sendHovered || sendSpot;
  // A click bounces the button from its resting size, as before.
  const sendSize = sendBouncing ? SEND_SIZE : sendSpot ? SEND_SPOT_SIZE : sendHovered ? SEND_HOVER_SIZE : SEND_SIZE;
  const nextMsg = FACE1_MESSAGES[curIdx];

  return (
    <div style={{ display: 'flex', justifyContent: 'center', width: '100%' }}>
      <div style={{
        width: '88%',
        aspectRatio: '966 / 1326',
        borderRadius: 18,
        background: PHONE_TOMATO,
        // The swollen send button reaches past the phone's edge; the bars carry their own corners.
        overflow: sendSpot ? 'visible' : 'hidden',
        position: 'relative',
        boxShadow: '0 16px 48px -10px rgba(217,78,58,0.45)',
      }}>
        {/* Chat header — who you're texting */}
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: 38,
          borderRadius: '18px 18px 0 0',
          background: 'rgba(0,0,0,0.22)',
          display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px',
          zIndex: 1,
        }}>
          <div style={{ width: 22, height: 22, borderRadius: '50%', background: PHONE_CREAM, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}>
            <div style={{ width: 24 }}>
              <BarberMascot isStatic color={PHONE_TOMATO} />
            </div>
          </div>
          <span style={{ fontFamily: 'var(--font-dmsans), sans-serif', fontSize: 11.5, fontWeight: 700, color: PHONE_CREAM, letterSpacing: '0.02em' }}>
            ShapeUp
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 'auto' }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#52ca78', boxShadow: '0 0 0 2px rgba(82,202,120,0.28)', flexShrink: 0 }} />
            <span style={{ fontFamily: 'var(--font-dmsans), sans-serif', fontSize: 9, fontWeight: 600, color: 'rgba(255,248,234,0.75)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
              online
            </span>
          </span>
        </div>
        {/* Chat scroll area */}
        <div
          ref={chatAreaRef}
          style={{
            position: 'absolute', top: 38, left: 0, right: 0, bottom: 76,
            overflow: 'hidden',
          }}
        >
          <div
            ref={msgListRef}
            style={{
              position: 'absolute', top: 16, left: 0, right: 0,
              display: 'flex', flexDirection: 'column', gap: 7,
              padding: '0 12px',
            }}
          >
            {[...msgs].reverse().map(m => <DescribeMsgBubble key={m.id} msg={m} />)}
          </div>
        </div>
        {/* Typing bar */}
        <div style={{
          position: 'absolute', bottom: 0, left: 0, right: 0, height: 76,
          borderRadius: '0 0 18px 18px',
          background: 'rgba(0,0,0,0.22)',
          display: 'flex', alignItems: 'center', padding: '0 14px', gap: 10,
        }}>
          <div style={{
            flex: 1, background: PHONE_CREAM, borderRadius: 24,
            padding: '9px 16px',
            fontSize: 13.5, color: PHONE_INK,
            fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", Arial, sans-serif',
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
            lineHeight: 1.35,
            boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
          }}>
            {nextMsg}<span className="type-caret" />
          </div>
          {/* The button's place in the bar stays 44px; the button grows from its centre over it. */}
          <div style={{ width: SEND_SIZE, height: SEND_SIZE, flexShrink: 0, position: 'relative' }}>
          <button
            ref={sendBtnRef}
            data-spotlight={sendSpot ? '' : undefined}
            aria-label={t('Send')}
            onClick={handleSend}
            onMouseEnter={() => setSendHovered(true)}
            onMouseLeave={() => setSendHovered(false)}
            className={sendBouncing ? 'send-btn-bounce' : sendSpot ? 'send-btn-spotlight' : sendHovered ? undefined : 'send-btn-pulse'}
            style={{
              position: 'absolute', left: '50%', top: '50%',
              width: sendSize, height: sendSize, marginLeft: -sendSize / 2, marginTop: -sendSize / 2,
              borderRadius: '50%', padding: 0,
              background: PHONE_CREAM, border: 'none',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer',
              boxShadow: '0 4px 16px rgba(0,0,0,0.22)',
              overflow: 'hidden',
              transform: !sendBouncing && sendLit ? 'rotate(-14deg)' : undefined,
              transition: sendBouncing ? undefined : `width ${SEND_GROW}, height ${SEND_GROW}, margin ${SEND_GROW}, transform ${SEND_GROW}`,
            }}
          >
            {/* Tomato fill circle — grows from center on hover */}
            <div style={{
              position: 'absolute', inset: 0,
              borderRadius: '50%',
              background: PHONE_TOMATO,
              transform: sendLit ? 'scale(1)' : 'scale(0)',
              transition: 'transform 380ms cubic-bezier(0.34, 1.56, 0.64, 1)',
              transformOrigin: 'center',
              pointerEvents: 'none',
            }} />
            {/* CW tracing ring — starts at 12 o'clock, traces clockwise */}
            <svg
              style={{
                position: 'absolute', inset: 0, width: '100%', height: '100%',
                transform: 'rotate(-90deg)',
                transformOrigin: 'center',
                pointerEvents: 'none',
              }}
              viewBox="0 0 44 44"
            >
              <circle
                cx="22" cy="22" r="19.5"
                fill="none"
                strokeLinecap="round"
                strokeDasharray={`${2 * Math.PI * 19.5}`}
                style={{
                  stroke: 'rgba(255,255,255,0.82)',
                  strokeWidth: '2.5',
                  strokeDashoffset: sendLit ? 0 : 2 * Math.PI * 19.5,
                  transition: sendLit
                    ? 'stroke-dashoffset 440ms cubic-bezier(0.4, 0, 0.2, 1) 20ms'
                    : 'stroke-dashoffset 320ms cubic-bezier(0.6, 0, 0.8, 0)',
                }}
              />
            </svg>
            {/* Arrow — white on hover */}
            <svg viewBox="0 0 12 12" fill="none" style={{ position: 'relative', zIndex: 1, width: (sendSize * 17) / SEND_SIZE, height: (sendSize * 17) / SEND_SIZE, transition: sendBouncing ? undefined : `width ${SEND_GROW}, height ${SEND_GROW}` }}>
              <path
                d="M6 10.5V1.5M6 1.5L2.5 5M6 1.5L9.5 5"
                stroke={sendLit ? 'rgba(255,255,255,0.95)' : PHONE_TOMATO}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ transition: 'stroke 180ms ease' }}
              />
            </svg>
          </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─────────────── Show Barber Demo (face2 swiper, no phone) ─────────────── */
function ShowBarberDemo({ activeIdx }: { activeIdx?: number }) {
  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <Image src="/blob.webp" alt="" width={619} height={677} sizes="(max-width: 768px) calc(100vw - 84px), calc((min(100vw, 1320px) - 152px) / 3 - 44px)" style={{ width: '100%', height: 'auto', display: 'block' }} />
      <Face1VideoSwiper externalIdx={activeIdx} disableInteraction />
      {/* Live request pill — names what's rendering, re-pops on every send */}
      <div style={{ position: 'absolute', bottom: '5%', left: '50%', transform: 'translateX(-50%)', zIndex: 3, pointerEvents: 'none' }}>
        <span
          key={activeIdx ?? -1}
          className="popup-in"
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 9,
            background: 'var(--ink)', color: 'var(--cream)',
            borderRadius: 9999, padding: '9px 18px',
            boxShadow: '0 10px 26px -6px rgba(0,0,0,0.45)',
            whiteSpace: 'nowrap',
          }}
        >
          <span className="dot-open" style={{ width: 8, height: 8 }} />
          {/* Bold DM Sans (the app's UI face): the thin italic serif wasn't readable at this size. */}
          <span className="font-sans" style={{ fontWeight: 700, fontSize: 15, lineHeight: 1, letterSpacing: '0.01em' }}>
            {activeIdx !== undefined ? `\u201C${FACE1_MESSAGES[activeIdx]}\u201D` : 'your current cut'}
          </span>
        </span>
      </div>
    </div>
  );
}

/* ─────────────── Landing Page ─────────────── */
/* ─────────────── Landing Pricing Section ─────────────── */
/* ─────────────── Landing Pricing Cards ─────────────── */
const PRICING_PLANS = [
  {
    id: 'free',
    label: 'Free',
    price: 'Free',
    sub: 'forever',
    tokens: null as number | null,
    perToken: null as string | null,
    tokenLabel: 'Prebaked styles',
    line: 'Browse 30+ expert-curated styles rendered on your 3D scan — no generation needed, no cost ever.',
    cta: 'Start free',
    featured: false,
    freeOnly: true,
  },
  {
    id: 'starter',
    label: 'Starter',
    price: 'Free',
    sub: 'limited time',
    tokens: 8,
    perToken: null,
    tokenLabel: '8 haircut generations',
    line: 'Every look is on the house for a limited time — try a fade, a crop, and a taper, all free.',
    cta: 'Start free',
    featured: false,
    freeOnly: false,
  },
  {
    id: 'popular',
    label: 'Explorer',
    price: '$4.99',
    sub: 'one-time',
    tokens: 50,
    perToken: '10¢',
    tokenLabel: '50 haircut generations',
    line: '50 looks to explore. Find what works for your face shape, then walk in with a reference photo.',
    cta: 'Get 50 looks',
    featured: true,
    freeOnly: false,
  },
  {
    id: 'pro',
    label: 'Pro',
    price: '$14.99',
    sub: 'one-time',
    tokens: 200,
    perToken: '7.5¢',
    tokenLabel: '200 haircut generations',
    line: 'Serious about your hair. 200 looks at 7.5¢ each — experiment until you find a signature style.',
    cta: 'Get 200 looks',
    featured: false,
    freeOnly: false,
  },
] as const;

/* ─────────────── Pricing CTA Button ─────────────── */
const POPULAR_RING_POS = [
  { x: 28, y: 30, delay: 30  },
  { x: 70, y: 68, delay: 110 },
  { x: 78, y: 26, delay: 0   },
  { x: 38, y: 74, delay: 80  },
] as const;

function PricingCTAButton({
  variant,
  children,
  onClick,
  disabled = false,
}: {
  variant: 'free' | 'starter' | 'popular' | 'pro';
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const [animKey, setAnimKey] = useState(0);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [btnSize, setBtnSize] = useState({ w: 260, h: 46 });
  const isMobile = useIsMobile();

  useLayoutEffect(() => {
    if (!btnRef.current) return;
    const ro = new ResizeObserver(() => {
      if (!btnRef.current) return;
      setBtnSize({ w: btnRef.current.offsetWidth, h: btnRef.current.offsetHeight });
    });
    ro.observe(btnRef.current);
    return () => ro.disconnect();
  }, []);

  const onEnterBtn = () => { setHovered(true); setAnimKey(k => k + 1); };
  const onLeaveBtn = () => { setHovered(false); };

  const fillColor =
    variant === 'pro' ? 'rgb(240,70,130)' :
    variant === 'popular'  ? 'rgb(80,150,255)'  :
    variant === 'starter'  ? 'rgb(248,200,24)'  :
    'rgba(255,248,234,0.92)';
  const hoverText = (variant === 'popular' || variant === 'pro') ? '#ffffff' : 'rgba(42,32,26,0.9)';
  const baseStyle: React.CSSProperties =
    variant === 'popular'  ? { border: '1px solid rgba(55,110,210,0.5)',  background: 'rgba(55,110,210,0.22)', color: 'rgba(255,248,234,0.78)', boxShadow: '0 4px 22px rgba(55,110,210,0.18)' } :
    variant === 'pro' ? { border: '1px solid rgba(220,70,120,0.43)', background: 'rgba(220,70,120,0.05)', color: 'rgba(255,248,234,0.82)' } :
    variant === 'starter'  ? { border: '1px solid rgba(248,200,24,0.32)', background: 'rgba(248,200,24,0.06)', color: 'var(--cream)' } :
                             { border: '1px solid rgba(255,248,234,0.18)', background: 'rgba(255,248,234,0.07)', color: 'var(--cream)' };

  const LT_BR = 12;
  const ringColor =
    variant === 'starter'  ? 'rgba(255,238,148,0.88)' :
    variant === 'pro' ? 'rgba(255,190,218,0.88)' :
    'rgba(255,255,255,0.85)';
  const hoverScale = variant === 'pro' ? 'scale(1.14)' : variant === 'popular' ? 'scale(1.05)' : 'scale(1.04)';
  const hoverShadow =
    variant === 'popular'  ? '0 8px 48px -2px rgba(80,150,255,0.95), 0 0 56px rgba(80,150,255,0.65), 0 0 100px rgba(80,150,255,0.28)' :
    variant === 'pro' ? '0 8px 40px -4px rgba(240,70,130,0.7), 0 0 32px rgba(240,70,130,0.38)' :
    variant === 'starter'  ? '0 8px 28px -4px rgba(248,200,24,0.45), 0 0 16px rgba(248,200,24,0.24)' :
                             '0 8px 28px -4px rgba(255,248,234,0.32), 0 0 14px rgba(255,248,234,0.12)';

  return (
    <div
      style={{
        position: 'relative',
        transition: 'transform 340ms cubic-bezier(0.34,1.56,0.64,1), box-shadow 280ms ease',
        transform: hovered ? hoverScale : 'scale(1)',
        boxShadow: hovered ? hoverShadow : undefined,
        borderRadius: LT_BR,
      }}
      onMouseEnter={onEnterBtn}
      onMouseLeave={onLeaveBtn}
    >
      <button
        ref={btnRef}
        onClick={onClick}
        disabled={disabled}
        style={{
          position: 'relative', overflow: 'hidden',
          width: '100%', padding: isMobile ? '18px 16px' : (variant === 'pro' ? '12px 15px' : '13px 16px'),
          fontFamily: 'var(--font-dmsans), sans-serif',
          fontSize: isMobile ? 16 : (variant === 'pro' ? 12 : 13), fontWeight: 700, borderRadius: LT_BR,
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.6 : 1,
          display: 'block',
          ...baseStyle,
        }}
      >
        {/* Main fill — inset rect matching button shape */}
        <span aria-hidden style={{
          position: 'absolute', inset: 0,
          background: fillColor,
          clipPath: hovered ? `inset(0% round ${LT_BR - 1}px)` : `inset(50%)`,
          transition: 'clip-path 240ms cubic-bezier(0.16,1,0.3,1)',
          pointerEvents: 'none', zIndex: 0,
        }} />

        {/* Starter: expanding ring */}
        {variant === 'starter' && hovered && (
          <span key={`ring-${animKey}`} aria-hidden style={{
            position: 'absolute', left: '50%', top: '50%',
            width: 2, height: 2, borderRadius: '50%',
            transform: 'translate(-50%,-50%)',
            pointerEvents: 'none', zIndex: 1,
            animation: 'starter-ring-grow 720ms cubic-bezier(0.16,1,0.3,1) forwards',
          }} />
        )}

        {/* Popular: four expanding circle rings */}
        {variant === 'popular' && hovered && POPULAR_RING_POS.map((p, i) => (
          <span key={`pcircle-${animKey}-${i}`} aria-hidden style={{
            position: 'absolute', left: `${p.x}%`, top: `${p.y}%`,
            width: 2, height: 2, borderRadius: '50%',
            transform: 'translate(-50%,-50%)',
            pointerEvents: 'none', zIndex: 1,
            animation: `popular-circle-grow 780ms ${p.delay}ms cubic-bezier(0.16,1,0.3,1) forwards`,
          }} />
        ))}

        {/* Pro: four expanding pink circle rings */}
        {variant === 'pro' && hovered && POPULAR_RING_POS.map((p, i) => (
          <span key={`ltcircle-${animKey}-${i}`} aria-hidden style={{
            position: 'absolute', left: `${p.x}%`, top: `${p.y}%`,
            width: 2, height: 2, borderRadius: '50%',
            transform: 'translate(-50%,-50%)',
            pointerEvents: 'none', zIndex: 1,
            animation: `pro-circle-grow 780ms ${p.delay}ms cubic-bezier(0.16,1,0.3,1) forwards`,
          }} />
        ))}

        {/* Text — sits above all fills */}
        <span style={{
          position: 'relative', zIndex: 5, display: 'block', textAlign: 'center',
          color: hovered ? hoverText : undefined,
          transition: 'color 200ms ease',
        }}>
          {children}
        </span>
      </button>

      {/* CW tracing ring — outside overflow:hidden so it hugs the actual button border */}
      {variant !== 'free' && (
        <svg
          aria-hidden
          style={{
            position: 'absolute',
            top: -1, left: -1,
            width: btnSize.w + 2, height: btnSize.h + 2,
            pointerEvents: 'none', zIndex: 2, overflow: 'visible',
            opacity: hovered ? 1 : 0,
            transition: hovered ? 'opacity 40ms ease 10ms' : 'opacity 100ms ease',
          }}
        >
          {/* CW path: top → right → bottom → left */}
          <path
            d={`M ${1 + LT_BR} 1 L ${1 + btnSize.w - LT_BR} 1 A ${LT_BR} ${LT_BR} 0 0 1 ${1 + btnSize.w} ${1 + LT_BR} L ${1 + btnSize.w} ${1 + btnSize.h - LT_BR} A ${LT_BR} ${LT_BR} 0 0 1 ${1 + btnSize.w - LT_BR} ${1 + btnSize.h} L ${1 + LT_BR} ${1 + btnSize.h} A ${LT_BR} ${LT_BR} 0 0 1 1 ${1 + btnSize.h - LT_BR} L 1 ${1 + LT_BR} A ${LT_BR} ${LT_BR} 0 0 1 ${1 + LT_BR} 1 Z`}
            fill="none"
            stroke={ringColor}
            strokeWidth="2"
            pathLength={1000}
            strokeDasharray={1000}
            strokeDashoffset={hovered ? 0 : 1000}
            style={{
              transition: hovered
                ? 'stroke-dashoffset 360ms cubic-bezier(0.4, 0, 0.2, 1) 20ms'
                : 'stroke-dashoffset 195ms cubic-bezier(0.6, 0, 0.8, 0)',
            }}
          />
        </svg>
      )}
    </div>
  );
}

/* ─────────────── Trace-Border CTA ─────────────── */
/** How long the mid-page button takes to light all the way (its fill, then the trace round it). */
const LIT_MS = 450;
/** How much larger it is under the pointer. */
const POINTED_SCALE = 1.08;

function TraceBorderCta({
  onClick,
  children,
  variant,
  style,
}: {
  onClick: () => void;
  children: React.ReactNode;
  variant: 'blue' | 'tomato';
  style?: React.CSSProperties;
}) {
  const [pointed, setHovered] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [dims, setDims] = useState({ w: 0, h: 0 });
  // A phone cannot hover: there the button lights up, as if hovered, when it comes to the middle
  // 70% of the screen, and once it has lit all the way (LIT_MS: the fill and the trace are done)
  // it stays lit wherever the page goes after.
  const hovered = useInMiddleOfWindow(btnRef, 0.7, LIT_MS) || pointed;

  useLayoutEffect(() => {
    if (!btnRef.current) return;
    const update = () => {
      if (!btnRef.current) return;
      const r = btnRef.current.getBoundingClientRect();
      setDims({ w: r.width, h: r.height });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(btnRef.current);
    return () => ro.disconnect();
  }, []);

  const isBlue     = variant === 'blue';
  const TRACE_INSET = isBlue ? 3 : 2;
  const STROKE_W    = isBlue ? 1.5 : 3.75;
  const BR = 18;
  const rx = Math.max(2, BR - TRACE_INSET);
  const rw = Math.max(0, dims.w - TRACE_INSET * 2);
  const rh = Math.max(0, dims.h - TRACE_INSET * 2);
  const perimeter = dims.w > 0
    ? 2 * ((rw - 2 * rx) + (rh - 2 * rx)) + 2 * Math.PI * rx
    : 0;

  if (isBlue) {
    return (
      <button
        ref={btnRef}
        onClick={onClick}
        data-lit={hovered ? '' : undefined}
        style={{
          position: 'relative', overflow: 'hidden',
          borderRadius: BR,
          border: 'none',
          background: "url('/dark_charcoal.webp') center/cover no-repeat",
          cursor: 'pointer',
          transition: 'transform 300ms cubic-bezier(0.34,1.56,0.64,1)',
          transform: hovered ? 'scale(1.07)' : 'scale(1)',
          ...style,
        }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        {/* Blue fill — always visible at rest */}
        <span aria-hidden style={{
          position: 'absolute', inset: 0,
          background: 'rgb(80,150,255)',
          clipPath: `inset(${TRACE_INSET}px round ${rx}px)`,
          pointerEvents: 'none', zIndex: 0,
        }} />

        {/* White fill — grows in on hover */}
        <span aria-hidden style={{
          position: 'absolute', inset: 0,
          background: 'white',
          clipPath: hovered ? `inset(0% round ${BR}px)` : `inset(50% round ${rx}px)`,
          transition: 'clip-path 330ms cubic-bezier(0.16,1,0.3,1)',
          pointerEvents: 'none', zIndex: 1,
        }} />

        {/* White SVG outline — always drawn */}
        {perimeter > 0 && (
          <svg
            aria-hidden
            viewBox={`0 0 ${dims.w} ${dims.h}`}
            style={{
              position: 'absolute', inset: 0,
              width: '100%', height: '100%',
              pointerEvents: 'none', zIndex: 2,
            }}
          >
            <rect
              x={TRACE_INSET} y={TRACE_INSET}
              width={rw} height={rh}
              rx={rx} ry={rx}
              fill="none"
              stroke="white"
              strokeWidth={STROKE_W}
            />
          </svg>
        )}

        {/* Text */}
        <span style={{
          position: 'relative', zIndex: 3,
          color: hovered ? 'var(--char)' : 'var(--cream)',
          transition: 'color 200ms ease',
        }}>
          {children}
        </span>
      </button>
    );
  }

  // Tomato variant
  return (
    <button
      ref={btnRef}
      onClick={onClick}
      data-lit={hovered ? '' : undefined}
      className="trace-cta"
      style={{
        position: 'relative', overflow: 'hidden',
        borderRadius: BR,
        border: 'none',
        background: 'rgba(255,248,234,0.97)',
        color: 'var(--tomato)',
        cursor: 'pointer',
        // Under the pointer it grows a little, eased all the way with no bounce (a phone's
        // lit button stays its own size: it is lit for good, not pointed at).
        transition: 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 250ms ease',
        transform: pointed ? `scale(${POINTED_SCALE})` : 'scale(1)',
        boxShadow: hovered ? '0 0 0 1.5px rgba(90,72,55,0)' : '0 0 0 1.5px rgba(90,72,55,0.40)',
        ...style,
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* Tomato fill — expands on hover */}
      <span aria-hidden style={{
        position: 'absolute', inset: 0,
        background: 'var(--tomato)',
        clipPath: hovered ? `inset(0% round ${BR}px)` : `inset(50% round ${rx}px)`,
        transition: 'clip-path 330ms cubic-bezier(0.16,1,0.3,1)',
        pointerEvents: 'none', zIndex: 0,
      }} />

      {/* Golden SVG trace — draws on hover */}
      {perimeter > 0 && (
        <svg
          aria-hidden
          viewBox={`0 0 ${dims.w} ${dims.h}`}
          style={{
            position: 'absolute', inset: 0,
            width: '100%', height: '100%',
            pointerEvents: 'none', zIndex: 1,
            filter: hovered
              ? 'drop-shadow(0 0 5px rgba(255,210,40,0.85)) drop-shadow(0 0 12px rgba(255,180,0,0.55))'
              : undefined,
            transition: 'filter 200ms ease',
          }}
        >
          <rect
            x={TRACE_INSET} y={TRACE_INSET}
            width={rw} height={rh}
            rx={rx} ry={rx}
            fill="none"
            stroke="rgba(255,210,40,0.92)"
            strokeWidth={STROKE_W}
            strokeDasharray={perimeter}
            strokeDashoffset={hovered ? 0 : perimeter}
            style={{ transition: `stroke-dashoffset ${hovered ? '415ms' : '106ms'} cubic-bezier(0.16,1,0.3,1)` }}
          />
        </svg>
      )}

      {/* Text */}
      <span style={{
        position: 'relative', zIndex: 2,
        color: hovered ? 'var(--cream)' : undefined,
        transition: 'color 200ms ease',
      }}>
        {children}
      </span>
    </button>
  );
}

function LandingPricingCards({ onPricingClick, checkoutLoading }: { onPricingClick: (planId: string) => void; checkoutLoading: string | null }) {
  const t = useT();
  const isMobile = useIsMobile();
  return (
    <div id="pricing" style={{ padding: '0 0 72px' }}>
      <Reveal>
      {/* Curved outer box — identical to standalone pricing page */}
      <div className="pricing-led-border" style={{
        borderRadius: 36,
        backgroundImage: 'url(/dark_charcoal.webp)', backgroundSize: '768px auto', backgroundRepeat: 'repeat', backgroundPosition: 'top left',
        overflow: 'hidden',
      }}>
        {/* Header */}
        <div style={{ padding: '52px 56px 52px', borderBottom: '1px solid rgba(255,248,234,0.14)', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 16, ...(isMobile ? { padding: '36px 20px' } : {}) }}>
          <h2 style={{ fontFamily: 'var(--font-fraunces), Georgia, serif', fontSize: 'clamp(2.8rem, 5vw, 4.2rem)', fontWeight: 800, color: 'var(--cream)', lineHeight: 1, margin: 0, letterSpacing: '-0.045em' }}>
            {t('pricing')}
          </h2>
          <p className="landing-sub" style={{ fontSize: 19, color: 'rgba(255,248,234,0.78)', margin: 0, maxWidth: 460, lineHeight: 1.45 }}>
            {t('See yourself in the cut before you sit in the chair.')}
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 4 }}>
            <div style={{
              background: 'linear-gradient(140deg, rgba(255,248,234,0.16) 0%, rgba(255,248,234,0.06) 100%)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              border: '1px solid rgba(255,248,234,0.26)',
              borderRadius: 18, padding: '16px 32px', textAlign: 'center',
            }}>
              <div style={{ fontFamily: 'var(--font-jetbrains), monospace', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(255,248,234,0.62)', marginBottom: 8 }}>
                {t('avg barber visit')}
              </div>
              <div style={{ fontFamily: 'var(--font-fraunces), Georgia, serif', fontSize: 'clamp(1.9rem, 2.6vw, 2.6rem)', fontWeight: 900, color: 'var(--cream)', lineHeight: 1, letterSpacing: '-0.03em' }}>
                $56
              </div>
            </div>

            <div style={{ color: 'rgba(255,248,234,0.35)', fontSize: 22, lineHeight: 1 }}>→</div>

            <div style={{
              background: 'linear-gradient(140deg, rgba(82,202,120,0.22) 0%, rgba(82,202,120,0.07) 100%)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              border: '1px solid rgba(82,202,120,0.42)',
              borderRadius: 18, padding: '16px 32px', textAlign: 'center',
            }}>
              <div style={{ fontFamily: 'var(--font-jetbrains), monospace', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(82,202,120,0.9)', marginBottom: 8 }}>
                {t('1 haircut generation')}
              </div>
              <div style={{ fontFamily: 'var(--font-fraunces), Georgia, serif', fontSize: 'clamp(1.9rem, 2.6vw, 2.6rem)', fontWeight: 900, color: '#52ca78', lineHeight: 1, letterSpacing: '-0.03em' }}>
                8¢
              </div>
            </div>
          </div>
        </div>

        {/* Plan cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, padding: '16px 20px 20px', ...(isMobile ? { gridTemplateColumns: '1fr' } : {}) }}>
          {PRICING_PLANS.map((plan) => {
            const isFeatured = plan.featured;
            return (
              <div
                key={plan.id}
                style={{
                  padding: '28px 24px 32px',
                  display: 'flex', flexDirection: 'column',
                  borderRadius: 16,
                  border: isFeatured
                    ? '1px solid rgba(80,150,255,0.55)'
                    : '1px solid rgba(255,248,234,0.14)',
                  background: isFeatured
                    ? 'linear-gradient(160deg, rgba(255,248,234,0.1) 0%, rgba(255,248,234,0.05) 100%)'
                    : 'rgba(255,248,234,0.04)',
                  backdropFilter: 'blur(10px)',
                  WebkitBackdropFilter: 'blur(10px)',
                  boxShadow: isFeatured
                    ? '0 8px 40px rgba(80,150,255,0.18), inset 0 1px 0 rgba(255,248,234,0.13)'
                    : 'inset 0 1px 0 rgba(255,248,234,0.09)',
                  position: 'relative',
                }}
              >
                {isFeatured && (
                  <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, background: 'rgba(80,150,255,0.9)', borderRadius: '16px 16px 0 0' }} />
                )}

                <div style={{
                  fontFamily: 'var(--font-jetbrains), monospace',
                  fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.18em', fontWeight: 600,
                  color: isFeatured ? 'rgba(80,150,255,0.9)' : 'rgba(255,248,234,0.58)',
                  marginBottom: 14, display: 'flex', alignItems: 'center', gap: 6,
                }}>
                  {t(plan.label)}
                  {isFeatured && (
                    <span style={{ background: 'rgba(80,150,255,0.2)', color: 'rgba(80,150,255,0.9)', borderRadius: 9999, padding: '2px 8px', fontSize: 9 }}>
                      {t('popular')}
                    </span>
                  )}
                </div>

                <div style={{ marginBottom: 4 }}>
                  <span style={{
                    fontFamily: 'var(--font-fraunces), Georgia, serif',
                    fontSize: 'clamp(2rem, 3vw, 2.8rem)', fontWeight: 900,
                    color: 'var(--cream)', lineHeight: 1, letterSpacing: '-0.03em',
                  }}>
                    {plan.price}
                  </span>
                </div>

                <div style={{
                  fontFamily: 'var(--font-jetbrains), monospace',
                  fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.12em',
                  color: 'rgba(255,248,234,0.48)', marginBottom: 20,
                }}>
                  {plan.perToken ? '' : t(plan.sub)}
                </div>

                <div style={{ borderTop: '1px solid rgba(255,248,234,0.13)', marginBottom: 18 }} />

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <div style={{
                    width: 26, height: 26, borderRadius: '50%', flexShrink: 0,
                    background: plan.id === 'starter' ? 'rgba(248,200,24,0.18)' : plan.id === 'pro' ? 'rgba(240,70,130,0.18)' : plan.freeOnly ? 'rgba(255,248,234,0.07)' : 'rgba(80,150,255,0.18)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    <img src="/shapeup_token.webp" alt={t('token')} draggable={false} style={{ width: 26, height: 26, borderRadius: '50%', display: 'block' }} />
                  </div>
                  <span style={{ fontFamily: 'var(--font-dmsans), sans-serif', fontSize: 15, fontWeight: 700, color: 'var(--cream)' }}>
                    {t(plan.tokenLabel)}
                  </span>
                </div>

                <p style={{
                  fontFamily: 'var(--font-dmsans), sans-serif',
                  fontSize: 13, color: 'rgba(255,248,234,0.64)', lineHeight: 1.55,
                  margin: '0 0 24px', flex: 1,
                }}>
                  {t(plan.line)}
                </p>

                <PricingCTAButton
                  variant={plan.id}
                  onClick={() => onPricingClick(plan.id)}
                  disabled={checkoutLoading === plan.id}
                >
                  {checkoutLoading === plan.id ? '…' : t(plan.cta)}
                </PricingCTAButton>
              </div>
            );
          })}
        </div>

        {/* Footer note inside the box */}
        <div style={{ padding: '20px 56px 24px', borderTop: '1px solid rgba(255,248,234,0.13)', textAlign: 'center' }}>
          <span style={{ fontFamily: 'var(--font-jetbrains), monospace', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.14em', color: 'rgba(255,248,234,0.42)' }}>
            {t('one-time purchase · no subscription · secured by stripe')}
          </span>
        </div>
      </div>
      </Reveal>
    </div>
  );
}

function LandingPage({ onEnter }: { onEnter: () => void }) {
  const t = useT();
  const isMobile = useIsMobile();

  const { isSignedIn } = useUser();
  const meUser = useQuery(api.users.getMe);
  const [pendingAction, setPendingAction] = useState<null | { type: 'free' } | { type: 'paid'; planId: string }>(null);
  const [authVisible, setAuthVisible] = useState(false);
  const [authClosing, setAuthClosing] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState<string | null>(null);
  const [checkoutPending, setCheckoutPending] = useState(false);

  // If returning from Google OAuth with a pending checkout, show a loading screen
  // immediately (before first paint) so the user never sees the landing page.
  useLayoutEffect(() => {
    if (sessionStorage.getItem('pendingPlanId')) setCheckoutPending(true);
  }, []);

  useEffect(() => {
    if (pendingAction) {
      requestAnimationFrame(() => requestAnimationFrame(() => setAuthVisible(true)));
    }
  }, [pendingAction]);

  // After Google OAuth redirect, isSignedIn flips to true on a fresh page load.
  // pendingAction state is gone, so we recover the plan from sessionStorage.
  useEffect(() => {
    if (!isSignedIn) return;
    const planId = sessionStorage.getItem('pendingPlanId');
    if (!planId) return;
    sessionStorage.removeItem('pendingPlanId');
    runCheckout(planId);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSignedIn]);

  const dismissAuth = () => {
    setAuthClosing(true);
    setTimeout(() => { setPendingAction(null); setAuthVisible(false); setAuthClosing(false); }, 320);
  };

  const runCheckout = async (planId: string) => {
    sessionStorage.setItem('preCheckoutCredits', String(meUser?.credits ?? 0));
    setCheckoutLoading(planId);
    try {
      await startCheckout({ plan: planId, source: 'landing_page' });
    } finally { setCheckoutLoading(null); }
  };

  const handleFreeTry = () => {
    if (isSignedIn) { onEnter(); return; }
    setPendingAction({ type: 'free' });
  };

  const handlePricingClick = (planId: string) => {
    // Starter is free for a limited time — route it like the free tier, never checkout.
    if (planId === 'free' || planId === 'starter') { handleFreeTry(); return; }
    if (!isSignedIn) { setPendingAction({ type: 'paid', planId }); return; }
    if (checkoutLoading) return;
    runCheckout(planId);
  };

  const handleAuthDone = () => {
    const action = pendingAction;
    setPendingAction(null);
    setAuthVisible(false);
    setAuthClosing(false);
    if (!action || action.type === 'free') { onEnter(); return; }
    runCheckout(action.planId);
  };

  // (lib/glideTo: where it is going is read again on every frame, since the story above the
  // section gives its scroll back on the way down.)
  const smoothScrollTo = (id: string, extraOffset = 0) => {
    const el = document.getElementById(id);
    if (el) glideTo(el, window.innerHeight * 0.1 - extraOffset);
  };

  useKeepScrollAcrossBreakpoint();
  useRestoreScroll('shapeup.scroll.landing');
  const scrollToHowItWorks = () => smoothScrollTo('how-it-works');
  const scrollToPricing = () => smoothScrollTo('pricing');

  const [describeActiveIdx, setDescribeActiveIdx] = useState<number | undefined>(undefined);
  // Which of the tried options the page shows: the shipped ones, always, in production. In
  // development a choice stored in the browser can swap one in (see useHeroLabChoice).
  const lab = heroLabView(useHeroLabChoice(process.env.NODE_ENV === 'development'));
  // The dashboard is for the signed in, and the landing page is only shown to those who are not
  // (the middleware sends the others on). So its two ways there, the nav's button and the
  // closing "Try It", bring the sign-in card into view and put the cursor in its email box. (With
  // no card on the page, as in waitlist mode, they go to the dashboard as they did.)
  const toSignIn = () => {
    const email = document.querySelector<HTMLInputElement>('.signup-card input[type="email"]');
    const card = email?.closest<HTMLElement>('.signup-card');
    if (!email || !card) { window.location.href = '/dashboard'; return; }
    const calm = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    card.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    email.focus({ preventScroll: true });
  };
  const [logoHover, setLogoHover] = useState(false);

  if (checkoutPending) {
    return (
      <div style={{
        position: 'fixed', inset: 0,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        background: '#faf9f6', gap: 20,
      }}>
        <div style={{
          width: 44, height: 44, borderRadius: '50%',
          border: '3px solid #e5e3de',
          borderTopColor: '#c0392b',
          animation: 'spin 0.75s linear infinite',
        }} />
        <span style={{ fontFamily: 'var(--font-fraunces), Georgia, serif', fontSize: 18, color: '#555', fontWeight: 600 }}>
          {t('Opening checkout…')}
        </span>
      </div>
    );
  }

  return (
    <main className="landing relative min-h-screen overflow-x-clip">
      {/* ─── Light section ─── */}
      {/* The paper is drawn at the section's width and repeated down it, not stretched to cover it:
          the section is many windows tall (the pinned story), and `cover` blew the 1536x1024
          picture up about nine times to reach, so its faint mottling became grey smudges
          behind the hero, and their size changed whenever the section's height did. Never
          narrower than 1100px, so on a phone it is not a tiny tile. */}
      <div className="lp-paper" style={{ backgroundImage: 'url(/offwhitebg.webp)', backgroundSize: 'max(100%, 1100px) auto', backgroundPosition: 'center top', position: 'relative' }}>
      {/* Gradient blobs */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(ellipse 800px 500px at 10% 5%, rgba(255,212,184,0.55), transparent 60%),' +
            'radial-gradient(ellipse 600px 400px at 90% 90%, rgba(107,153,191,0.14), transparent 60%),' +
            'radial-gradient(ellipse 500px 350px at 55% 50%, rgba(255,231,176,0.3), transparent 70%)',
        }}
      />

      <div className="relative z-10 lp-shell" style={{ maxWidth: 1320, margin: '0 auto' }}>

        {/* ── Nav ── */}
        <nav className="anim-fade-in lp-nav" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'relative', zIndex: 5 }}>
          <div
            style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'default' }}
            onMouseEnter={() => setLogoHover(true)}
            onMouseLeave={() => setLogoHover(false)}
          >
            <div style={{ width: 46 }}><BarberMascot isStatic={!logoHover} snap={logoHover} color="#2a201a" /></div>
            <Wordmark />
          </div>
          <div className="lp-nav-links" style={{ display: 'flex', alignItems: 'center' }}>
            {/* Desktop fits all three. Mobile only has room for two, so "how it
                works" is dropped there (by CSS: .lp-nav-desk), leaving pricing + contact us. */}
            <>
                <button
                  onClick={scrollToHowItWorks}
                  className="nav-geist nav-link-squiggle lp-nav-desk"
                  style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: 'var(--char)', fontSize: 16, fontWeight: 700, opacity: 0.7, transition: 'opacity 140ms ease, background-size 340ms cubic-bezier(.2,.85,.2,1)' }}
                  onMouseEnter={e => ((e.target as HTMLElement).style.opacity = '1')}
                  onMouseLeave={e => ((e.target as HTMLElement).style.opacity = '0.7')}
                >
                  {t('how it works')}
                </button>
                <span aria-hidden className="lp-nav-desk" style={{ width: 1, height: 15, background: 'rgba(42,32,26,0.22)', flexShrink: 0 }} />
            </>
            {!FREE_MODE && (
              <button
                onClick={scrollToPricing}
                className="nav-geist nav-link-squiggle"
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: 'var(--char)', fontSize: 16, fontWeight: 700, opacity: 0.7, transition: 'opacity 140ms ease, background-size 340ms cubic-bezier(.2,.85,.2,1)', ...(isMobile ? { fontSize: 15 } : {}) }}
                onMouseEnter={e => ((e.target as HTMLElement).style.opacity = '1')}
                onMouseLeave={e => ((e.target as HTMLElement).style.opacity = '0.7')}
              >
                {t('pricing')}
              </button>
            )}
            {!FREE_MODE && <span aria-hidden style={{ width: 1, height: 15, background: 'rgba(42,32,26,0.22)', flexShrink: 0, ...(isMobile ? { height: 18 } : {}) }} />}
            <Link
              href="/contact"
              className="nav-geist lp-nav-link"
              style={{ textDecoration: 'none', color: 'var(--char)', fontWeight: 700, opacity: 0.7, transition: 'opacity 140ms ease' }}
              onMouseEnter={e => ((e.currentTarget as HTMLElement).style.opacity = '1')}
              onMouseLeave={e => ((e.currentTarget as HTMLElement).style.opacity = '0.7')}
            >
              {t('contact us')}
            </Link>
          </div>
          <BouncyButton
            onClick={toSignIn}
            className="btn-tomato btn-lift-half nav-geist"
            style={{ padding: '11px 22px', fontSize: 15, borderRadius: 10 }}
          >
            {t('dashboard')}
          </BouncyButton>
        </nav>

        {/* ── Hero ── */}
        <div
          // Two equal columns: the words and the sign-up card centred in the left half, the
          // picture in the right; one column on a phone. The columns, like everything else
          // above the fold, are set by CSS (.lp-hero, globals.css) and not by useIsMobile: that
          // is false until the script has run, so a phone drew the laptop layout and then jumped.
          className="lp-hero"
          style={{ display: 'grid', alignItems: 'center', position: 'relative' }}
        >
          {/* Left */}
          <div style={{ position: 'relative', zIndex: 2, textAlign: 'center' }}>
            {/* The page's one h1. `lab` is the option picked (see useHeroLabChoice); it is all null on the shipped page. */}
            <h1
              className="type-chonk lp-hero-h1"
              style={{ color: 'var(--ink)', ...lab.headFont?.style }}
            >
              <div className="hero-rise delay-100" style={lab.headFont ? { fontSize: `${lab.headFont.scale}em` } : undefined}>{lab.headline ? lab.headline[0] : t('test-drive')}</div>
              <div className="hero-rise delay-200" style={lab.headFont ? { fontSize: `${lab.headFont.scale}em` } : undefined}>{lab.headline ? lab.headline[1] : <>{t('your')} {t('next cut')}.</>}</div>
            </h1>

            <p
              className="landing-sub lp-hero-sub hero-rise delay-300"
              style={{
                color: 'var(--char)', maxWidth: 480, margin: '18px auto 0', lineHeight: 1.45,
                ...(lab.subFont ? { ...lab.subFont.style, fontSize: (isMobile ? 17 : 19) * lab.subFont.scale } : {}),
              }}
            >
              {lab.sub
                ? lab.sub.map((line, i) => <span key={i}>{i > 0 && <br />}{line}</span>)
                // "you" is the emphasis: its colour (the blue of the text you send, further down) and its weight.
                : <>{t('endless imagination for who')}{' '}<em className="landing-sub__you">&ldquo;{t('you')}&rdquo;</em>{' '}{t('could be.')}</>}
            </p>

            <div className="hero-rise delay-400 lp-hero-signup" style={{ display: 'flex', justifyContent: 'center', marginTop: 36 }}>
              {/* (.lp-signup: the card's words are not bold, and a font picked for it in development
                  is handed to the card as --signup-font; with none, the card is in its own Hanken
                  Grotesk. `contents`: no box of its own.) */}
              <div className="lp-signup" style={{ display: 'contents', ...(lab.signupFont ? { '--signup-font': lab.signupFont } : {}) } as React.CSSProperties}>
                <SignUpWidget onEnter={onEnter} />
              </div>
            </div>
          </div>

          {/* Right — blob visual */}
          <div
            style={{ position: 'relative', display: 'flex', alignItems: 'center', userSelect: 'none', WebkitUserSelect: 'none' }}
            className="hero-blob-in lp-hero-art"
          >
            <div className="lp-hero-art__inner" style={{ position: 'relative', width: '100%', zIndex: 1 }}>
              {/* priority: the blob is the hero's backdrop, above the fold; don't lazy-load it. */}
              <Image src="/blob.webp" alt="" width={619} height={677} sizes="(max-width: 768px) min(360px, calc(100vw - 40px)), min(624px, calc((min(100vw, 1320px) - 168px) / 2))" priority draggable={false} style={{ width: '100%', height: 'auto', display: 'block' }} />
              <HeroTurntable />
            </div>
          </div>
        </div>
      </div>

      {/* The problem section and the two wavy paper edges it sits between. On the sky ground the
          clouds run the full width behind all three, so the edges are the cut-out wave (paper
          above the curve, nothing below it) and not the picture that fades into white paper. */}
      <div className="problem-band" data-ground={lab.ground}>
      {/* The sky, held to the window behind the whole band (globals.css: .problem-band__sky). */}
      {lab.ground === 'sky' && <div className="problem-band__sky" aria-hidden="true"><div /></div>}
      {lab.ground === 'sky'
        // eslint-disable-next-line @next/next/no-img-element
        ? <img className="wave-cut" src="/landing_grounds/wave-cut.webp" alt="" width={3072} height={320} />
        // eslint-disable-next-line @next/next/no-img-element
        : <img src="/transition2.webp" alt="" width={1536} height={160} style={{ display: 'block', width: '100%', height: 'auto' }} />}

      <div className="problem-band__inner">
      <div style={{ maxWidth: 1320, margin: '0 auto', padding: '0 56px', ...(isMobile ? { padding: '0 20px' } : {}) }}>

        {/* ── Problem section ── */}
        <div className="problem" data-ground={lab.ground} data-sign-enter={lab.signEnter ?? 'mist-long'} style={lab.signFont as React.CSSProperties | undefined}>
          {/* The thread and the lane under it: a story the scroll plays, pinned while it does. */}
          <ProblemStory sent={t('you describe it.')} received={t('your barber hears something different...')} doodles={lab.doodles} statText={lab.statText as StatText | undefined} rule={lab.rule as ThreadRule | undefined} laneLine={lab.laneLine as LaneLine | undefined} />

          {/* What we do about it, on the blue rug. */}
          <Reveal delay={120}>
            <p className="problem-bridge">
              {t('we show you how any hairstyle looks on your face. then, we give your barber the steps to make it happen.')}
            </p>
          </Reveal>
        </div>
      </div>
      </div>

      {lab.ground === 'sky'
        // eslint-disable-next-line @next/next/no-img-element
        ? <img className="wave-cut wave-cut--flip" src="/landing_grounds/wave-cut.webp" alt="" width={3072} height={320} />
        // eslint-disable-next-line @next/next/no-img-element
        : <img src="/transition2.webp" alt="" width={1536} height={160} style={{ display: 'block', width: '100%', height: 'auto', transform: 'scaleY(-1)' }} />}
      </div>

      <div style={{ maxWidth: 1320, margin: '0 auto', padding: '0 56px 80px', ...(isMobile ? { padding: '0 20px 60px' } : {}) }}>

        {/* ── Steps ── */}
        <div id="how-it-works" style={{ marginTop: 48, paddingTop: 8 }}>
          <Reveal delay={80}>
            <h2
              className="type-chonk"
              // 52px: the gap the removed subtitle used to provide before the step cards.
              style={{ fontSize: 'clamp(1.9rem, 3.2vw, 2.8rem)', color: 'var(--ink)', textAlign: 'center', lineHeight: 1.05, marginBottom: lab.stepCards ? 52 : 36 }}
            >
              {t('try it yourself')}:
            </h2>
          </Reveal>
          {/* The scroll demo; the three step cards it replaced are kept as an option (see useHeroLabChoice). */}
          {!lab.stepCards ? (lab.motion
            ? <HowItWorksReel variant={lab.demo as ReelStyle | undefined} motion={lab.motion as ReelMotion} />
            : <HowItWorksSend variant={lab.demo as ReelStyle | undefined} />) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 20, alignItems: 'stretch', position: 'relative', ...(isMobile ? { gridTemplateColumns: '1fr' } : {}) }}>

            {/* Step 1: Scan */}
            <Reveal wonk={-0.5} style={{ display: 'flex' }}>
            <div className="step-card" style={{
              flex: 1, display: 'flex', flexDirection: 'column',
              borderRadius: 24, overflow: 'hidden',
              border: '1.5px solid rgba(42,32,26,0.08)',
            }}>
              {/* Dark header */}
              <div style={{
                background: '#2a201a',
                padding: '20px 22px 18px',
                display: 'flex', alignItems: 'center', gap: 13,
                borderBottom: '3px solid var(--tomato)',
              }}>
                <span className="step-num">
                  <Image src="/1.webp" alt={t('Step 1')} width={50} height={50} style={{ width: 50, height: 50, objectFit: 'contain' }} />
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontFamily: "var(--font-montserrat), 'Montserrat', sans-serif", fontSize: 22, fontWeight: 800, color: '#F5F1EA', letterSpacing: '0.01em', textTransform: 'uppercase', lineHeight: 1 }}>{t('Selfie')}</span>
                  <span className="font-mono" style={{ fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '0.14em', color: 'rgba(245,241,234,0.42)' }}>{t('30 seconds')}</span>
                </div>
              </div>
              {/* Body — one selfie, polaroid treatment */}
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--cream)', padding: '30px 22px 26px' }}>
                <div className="polaroid wonky-sm-l" style={{ width: '78%', padding: '10px 10px 30px' }}>
                  <div className="tape tape-tl" />
                  <div className="tape tape-tr" />
                  <Image
                    src={FACE1_SELFIE}
                    alt={t('Scan your face')}
                    width={600} height={600}
                    style={{ width: '100%', height: 'auto', borderRadius: 2, display: 'block' }}
                  />
                </div>
              </div>
            </div>
            </Reveal>

            {/* Step 2: Describe */}
            <Reveal delay={120} wonk={0.4} style={{ display: 'flex' }}>
            <div className="step-card" style={{
              flex: 1, display: 'flex', flexDirection: 'column',
              borderRadius: 24, overflow: 'hidden',
              border: '1.5px solid rgba(42,32,26,0.08)',
            }}>
              {/* Dark header */}
              <div style={{
                background: '#2a201a',
                padding: '20px 22px 18px',
                display: 'flex', alignItems: 'center', gap: 13,
                borderBottom: '3px solid var(--tomato)',
              }}>
                <span className="step-num">
                  <Image src="/2.webp" alt={t('Step 2')} width={50} height={50} style={{ width: 50, height: 50, objectFit: 'contain' }} />
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontFamily: "var(--font-montserrat), 'Montserrat', sans-serif", fontSize: 22, fontWeight: 800, color: '#F5F1EA', letterSpacing: '0.01em', textTransform: 'uppercase', lineHeight: 1 }}>{t('Describe')}</span>
                  <span className="font-mono" style={{ fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '0.14em', color: 'rgba(245,241,234,0.42)' }}>{t('text it like a friend')}</span>
                </div>
              </div>
              {/* Body */}
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--cream)', padding: '24px 16px 20px', gap: 10 }}>
                <DescribePhoneDemo onSend={setDescribeActiveIdx} spotlight={false} />
              </div>
            </div>
            </Reveal>

            {/* Step 3: Show your barber */}
            <Reveal delay={240} wonk={-0.4} style={{ display: 'flex' }}>
            <div className="step-card" style={{
              flex: 1, display: 'flex', flexDirection: 'column',
              borderRadius: 24, overflow: 'hidden',
              border: '1.5px solid rgba(42,32,26,0.08)',
            }}>
              {/* Dark header */}
              <div style={{
                background: '#2a201a',
                padding: '20px 22px 18px',
                display: 'flex', alignItems: 'center', gap: 13,
                borderBottom: '3px solid var(--tomato)',
              }}>
                <span className="step-num">
                  <Image src="/3.webp" alt={t('Step 3')} width={50} height={50} style={{ width: 50, height: 50, objectFit: 'contain' }} />
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontFamily: "var(--font-montserrat), 'Montserrat', sans-serif", fontSize: 22, fontWeight: 800, color: '#F5F1EA', letterSpacing: '0.01em', textTransform: 'uppercase', lineHeight: 1 }}>{t('Show your barber')}</span>
                  <span className="font-mono" style={{ fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '0.14em', color: 'rgba(245,241,234,0.42)' }}>{t('your 3D preview, live')}</span>
                </div>
              </div>
              {/* Body */}
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--cream)', padding: '28px 22px 24px' }}>
                <ShowBarberDemo activeIdx={describeActiveIdx} />
              </div>
            </div>
            </Reveal>

            {/* ── Connector badges — the pipeline, made visible (horizontal layout only) ── */}
            {/* 1 → 2: quiet, sequence only */}
            <Reveal delay={460} style={{ position: 'absolute', left: 'calc(33.333% - 3.3px)', top: '50%', marginLeft: -17, marginTop: -17, zIndex: 5, ...(isMobile ? { display: 'none' } : {}) }}>
              <div style={{
                width: 34, height: 34, borderRadius: '50%',
                background: 'var(--cream)', border: '1.5px solid rgba(42,32,26,0.18)',
                boxShadow: '0 6px 18px -4px rgba(42,32,26,0.28)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'var(--ink)', fontWeight: 900, fontSize: 15,
                transform: 'rotate(-6deg)',
              }}>
                →
              </div>
            </Reveal>
            {/* 2 → 3: tomato, re-pops on every send — this link is live */}
            <Reveal delay={560} style={{ position: 'absolute', left: 'calc(66.667% + 3.3px)', top: '50%', marginLeft: -17, marginTop: -17, zIndex: 5, ...(isMobile ? { display: 'none' } : {}) }}>
              <div
                key={describeActiveIdx ?? -1}
                className={describeActiveIdx !== undefined ? 'popup-in' : ''}
                style={{
                  width: 34, height: 34, borderRadius: '50%',
                  background: 'var(--tomato)',
                  boxShadow: '0 6px 20px -4px rgba(217,78,58,0.6)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: 'var(--cream)', fontWeight: 900, fontSize: 15,
                }}
              >
                →
              </div>
            </Reveal>

          </div>
          )}
        </div>

        {/* ── Mid-page CTA ── */}
        <Reveal>
        <div style={{ textAlign: 'center', padding: '72px 0 16px' }}>
          {/* (Not on a phone: .lp-cta-line, globals.css.) */}
          <p className="landing-sub lp-cta-line" style={{ fontSize: 17, color: 'var(--char)', opacity: 0.75, margin: '0 0 20px' }}>
            {t('Explore your limitless possibilities.')}
          </p>
          <TraceBorderCta
            onClick={toSignIn}
            variant="tomato"
            style={{
              padding: '18px 44px',
              fontSize: 20,
              fontFamily: 'var(--font-fraunces), Georgia, serif',
              fontVariationSettings: "'SOFT' 100, 'WONK' 0, 'opsz' 144",
              fontWeight: 900,
              letterSpacing: '-0.01em',
            }}
          >
            {t("Try It (It's Free)")} →
          </TraceBorderCta>
        </div>
        </Reveal>

      </div>
      </div>

      {/* ── Transition image ── */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {/* (Its dark foot fades out over the dark section's own texture, which runs up under it:
          .foot-wave / .foot-dark in globals.css. Butted together, the two darks met in a line.) */}
      <img className="foot-wave" src="/transition.webp" alt="" width={1536} height={160} style={{ display: 'block', width: '100%', height: 'auto' }} />

      {/* ── Dark charcoal section ── */}
      <div className="foot-dark" style={{ backgroundImage: 'url(/dark_charcoal.webp)', backgroundSize: '768px auto', backgroundRepeat: 'repeat', backgroundPosition: 'top left' }}>
        <div style={{ maxWidth: 1320, margin: '0 auto', padding: '0 56px', ...(isMobile ? { padding: '0 20px' } : {}) }}>

          {/* ── Pricing ── (nothing while everything is free: the section is then only the footer) */}
          {!FREE_MODE && <LandingPricingCards onPricingClick={handlePricingClick} checkoutLoading={checkoutLoading} />}

          {/* ── Footer strip ── */}
          {/* (The rule divides the footer from the pricing above it; with nothing above, it goes.) */}
          <div style={{ borderTop: FREE_MODE ? 'none' : '1px solid rgba(255,248,234,0.22)', padding: '28px 0 40px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              {/* Instagram */}
              <a
                href="https://www.instagram.com/tryshapeup/"
                target="_blank"
                rel="noopener noreferrer"
                style={{ display: 'flex', alignItems: 'center', gap: 9, textDecoration: 'none', color: 'rgba(255,248,234,0.88)', opacity: 0.9, transition: 'opacity 140ms ease' }}
                onMouseEnter={e => ((e.currentTarget as HTMLAnchorElement).style.opacity = '1')}
                onMouseLeave={e => ((e.currentTarget as HTMLAnchorElement).style.opacity = '0.9')}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                  <circle cx="12" cy="12" r="4" />
                  <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
                </svg>
                <span className="font-sans" style={{ fontSize: 13, fontWeight: 500, letterSpacing: '0.01em' }}>@tryshapeup</span>
              </a>

              {/* Brand (desktop only: on phones the row is too tight for three items) */}
              {!isMobile && (
              <div style={{ textAlign: 'center' }}>
                <Wordmark onDark size={21} />
                <sup className="font-sans" style={{ fontSize: 9, marginLeft: 2, verticalAlign: 'super', color: 'rgba(255,248,234,0.7)' }}>™</sup>
              </div>
              )}

              {/* Email */}
              <a
                href="mailto:shapeup.ai@gmail.com"
                style={{ display: 'flex', alignItems: 'center', gap: 9, textDecoration: 'none', color: 'rgba(255,248,234,0.88)', opacity: 0.9, transition: 'opacity 140ms ease' }}
                onMouseEnter={e => ((e.currentTarget as HTMLAnchorElement).style.opacity = '1')}
                onMouseLeave={e => ((e.currentTarget as HTMLAnchorElement).style.opacity = '0.9')}
              >
                <span className="font-sans" style={{ fontSize: 13, fontWeight: 500, letterSpacing: '0.01em' }}>shapeup.ai@gmail.com</span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="4" width="20" height="16" rx="3" />
                  <polyline points="2,4 12,13 22,4" />
                </svg>
              </a>
            </div>
            <div style={{ textAlign: 'center', marginTop: 20 }}>
              {[
                { label: 'Privacy', href: '/privacy' },
                { label: 'Terms', href: '/terms' },
                { label: 'Biometric notice', href: '/biometric-notice' },
                { label: 'Delete my data', href: '/delete-my-data' },
                { label: 'Contact', href: '/contact' },
              ].map(({ label, href }, i) => (
                <span key={label}>
                  <a
                    href={href}
                    // Geist (Vercel's typeface), like the rest of the landing page's small type.
                    style={{ fontFamily: 'var(--font-geist), system-ui, sans-serif', fontSize: 11, fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(255,248,234,0.66)', textDecoration: 'none', transition: 'color 140ms ease' }}
                    onMouseEnter={e => ((e.target as HTMLElement).style.color = 'rgba(255,248,234,0.95)')}
                    onMouseLeave={e => ((e.target as HTMLElement).style.color = 'rgba(255,248,234,0.66)')}
                  >
                    {t(label)}
                  </a>
                  {i < 4 && <span style={{ fontFamily: 'var(--font-geist), system-ui, sans-serif', fontSize: 11, color: 'rgba(255,248,234,0.38)', margin: '0 14px' }}>·</span>}
                </span>
              ))}
            </div>
          </div>

        </div>
      </div>

      {pendingAction && createPortal(
        <div
          style={{
            position: 'fixed', inset: 0, zIndex: 60,
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            background: authVisible && !authClosing ? 'rgba(10,8,6,0.92)' : 'rgba(10,8,6,0)',
            transition: 'background 320ms ease',
          }}
          onClick={dismissAuth}
        >
          <button
            onClick={dismissAuth}
            style={{
              position: 'absolute', top: 24, right: 24,
              width: 36, height: 36, borderRadius: '50%',
              background: 'rgba(255,248,234,0.08)', border: '1px solid rgba(255,248,234,0.16)',
              color: 'rgba(255,248,234,0.55)', cursor: 'pointer', fontSize: 14,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              transition: 'background 160ms ease, color 160ms ease',
            }}
          >✕</button>
          <div
            onClick={e => e.stopPropagation()}
            style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 28,
              transform: authVisible && !authClosing ? 'translateY(0) scale(1)' : 'translateY(20px) scale(0.97)',
              opacity: authVisible && !authClosing ? 1 : 0,
              transition: 'transform 300ms cubic-bezier(.2,.85,.2,1), opacity 280ms ease',
            }}
          >
            <div style={{ textAlign: 'center' }}>
              <p style={{
                fontFamily: 'var(--font-jetbrains), monospace',
                fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.16em',
                color: 'rgba(255,248,234,0.45)', margin: '0 0 10px',
              }}>
                {pendingAction.type === 'free' ? t('create your account') : t('sign in to purchase')}
              </p>
              <h2 className="auth-modal-heading" style={{
                fontFamily: 'var(--font-fraunces), Georgia, serif',
                fontSize: 'clamp(2rem, 4vw, 2.8rem)', fontWeight: 900,
                color: 'var(--cream)', letterSpacing: '-0.03em', lineHeight: 0.95, margin: 0,
              }}>
                {pendingAction.type === 'free' ? t('Start exploring.') : t('One step away.')}
              </h2>
            </div>
            <SignUpWidget
              onEnter={handleAuthDone}
              large
              onBeforeGoogleRedirect={() => {
                if (pendingAction?.type === 'paid') {
                  sessionStorage.setItem('pendingPlanId', pendingAction.planId);
                }
              }}
            />
          </div>
        </div>,
        document.body
      )}
    </main>
  );
}

export default LandingPage;
