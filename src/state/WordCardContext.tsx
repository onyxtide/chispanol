import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { WordIndexCard, type ActiveWordRequest } from '../components/WordIndexCard';

interface WordCardContextValue {
  openWordCard: (req: ActiveWordRequest) => void;
  hideWordCard: () => void;
  registerPlaySentence: (fn: ((sentNum: number) => void) | null) => void;
  activeKey: string | null;
}

const WordCardContext = createContext<WordCardContextValue | null>(null);

export const WordCardProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [request, setRequest] = useState<ActiveWordRequest | null>(null);
  const reqRef = useRef<ActiveWordRequest | null>(null);
  reqRef.current = request;

  const writingRef = useRef<boolean>(false);
  const drewRef = useRef<boolean>(false);
  const openTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const playFnRef = useRef<((sentNum: number) => void) | null>(null);

  const clearTimers = () => {
    if (openTimer.current !== null) {
      window.clearTimeout(openTimer.current);
      openTimer.current = null;
    }
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };

  const hideWordCard = useCallback(() => {
    clearTimers();
    if (reqRef.current?.el) {
      reqRef.current.el.classList.remove('on');
    }
    writingRef.current = false;
    setRequest(null);
  }, []);

  const openWordCard = useCallback((next: ActiveWordRequest) => {
    clearTimers();
    if (reqRef.current?.el && reqRef.current.el !== next.el) {
      reqRef.current.el.classList.remove('on');
    }
    next.el.classList.add('on');
    setRequest({
      ...next,
      playSentence: next.playSentence || playFnRef.current || undefined,
    });
  }, []);

  const pinCurrentCard = useCallback(() => {
    clearTimers();
    setRequest((prev) => (prev ? { ...prev, pinned: true } : prev));
  }, []);

  const handleWritingChange = useCallback((writing: boolean) => {
    writingRef.current = writing;
  }, []);

  const registerPlaySentence = useCallback((fn: ((sentNum: number) => void) | null) => {
    playFnRef.current = fn;
  }, []);

  // Delegated pointer hover, paired sentence .lit highlight, keyboard & scroll handling
  useEffect(() => {
    const parseEl = (w: HTMLElement, pinned: boolean): ActiveWordRequest | null => {
      const k = w.dataset.k;
      if (!k) return null;
      const sentEl = w.closest('.s[data-s]') as HTMLElement | null;
      const sNumRaw = w.dataset.sn || sentEl?.dataset.s;
      return {
        el: w,
        key: k,
        extra: w.dataset.x || undefined,
        form: w.dataset.form || w.textContent || '',
        fallbackEl: w.dataset.el || undefined,
        fallbackEn: w.dataset.en || undefined,
        storyId: w.dataset.sid || undefined,
        sentenceNum: sNumRaw !== undefined ? Number(sNumRaw) : undefined,
        pinned,
      };
    };

    // Remember if a stroke started inside #card so dragging outside never dismisses it
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      drewRef.current = Boolean(target?.closest?.('#card'));
    };

    const onPointerOver = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest) return;

      // Highlight paired sentences in both languages
      const sent = target.closest('.s[data-s]') as HTMLElement | null;
      const box = sent?.closest('.sheet');
      document.querySelectorAll('.s.lit').forEach((x) => x.classList.remove('lit'));
      if (box && sent?.dataset.s !== undefined) {
        box.querySelectorAll(`.s[data-s="${sent.dataset.s}"]`).forEach((x) => x.classList.add('lit'));
      }

      if (e.pointerType === 'touch') return;

      // While practicing writing on the back of the card, hover never switches or dismisses it
      if (writingRef.current) {
        clearTimers();
        return;
      }

      const w = target.closest('.w') as HTMLElement | null;
      if (w) {
        if (closeTimer.current !== null) {
          window.clearTimeout(closeTimer.current);
          closeTimer.current = null;
        }
        if (openTimer.current !== null) window.clearTimeout(openTimer.current);
        const cur = reqRef.current;
        if (w !== cur?.el) {
          const delay = cur?.pinned ? 320 : cur ? 70 : 120;
          openTimer.current = window.setTimeout(() => {
            const parsed = parseEl(w, false);
            if (parsed) openWordCard(parsed);
          }, delay);
        }
      } else if (target.closest('#card')) {
        clearTimers();
      } else {
        if (openTimer.current !== null) {
          window.clearTimeout(openTimer.current);
          openTimer.current = null;
        }
        const cur = reqRef.current;
        if (cur && !cur.pinned) {
          if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
          closeTimer.current = window.setTimeout(() => hideWordCard(), 240);
        }
      }
    };

    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest) return;
      const w = target.closest('.w') as HTMLElement | null;
      if (w) {
        e.preventDefault();
        e.stopPropagation();
        const cur = reqRef.current;
        if (cur?.el === w && cur.pinned && !writingRef.current) {
          hideWordCard();
        } else {
          const parsed = parseEl(w, true);
          if (parsed) openWordCard(parsed);
        }
        return;
      }
      if (reqRef.current && !drewRef.current && !target.closest('#card')) {
        hideWordCard();
      }
      drewRef.current = false;
    };

    const onScroll = () => {
      const cur = reqRef.current;
      if (cur && !cur.pinned && !writingRef.current) hideWordCard();
    };

    const onFocusIn = (e: FocusEvent) => {
      if (writingRef.current) return;
      const w = (e.target as HTMLElement | null)?.closest?.('.w') as HTMLElement | null;
      if (w && w.matches(':focus-visible')) {
        const parsed = parseEl(w, false);
        if (parsed) openWordCard(parsed);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && reqRef.current) {
        if (writingRef.current) return; // WordIndexCard handles flipping back first
        const el = reqRef.current.el;
        hideWordCard();
        el.focus?.({ preventScroll: true });
        return;
      }
      const w = (e.target as HTMLElement | null)?.closest?.('.w') as HTMLElement | null;
      if (!w) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const parsed = parseEl(w, true);
        if (parsed) openWordCard(parsed);
        return;
      }
      const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (dir) {
        const container = w.closest('.sheet, .orig, .top') || document;
        const list = Array.from(container.querySelectorAll('.w')).filter(
          (x) => (x as HTMLElement).offsetParent !== null
        ) as HTMLElement[];
        const idx = list.indexOf(w);
        const next = list[idx + dir];
        if (next) {
          e.preventDefault();
          w.tabIndex = -1;
          next.tabIndex = 0;
          next.focus();
        }
      }
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointerover', onPointerOver);
    document.addEventListener('click', onClick);
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointerover', onPointerOver);
      document.removeEventListener('click', onClick);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('keydown', onKeyDown);
      clearTimers();
    };
  }, [openWordCard, hideWordCard]);

  return (
    <WordCardContext.Provider
      value={{
        openWordCard,
        hideWordCard,
        registerPlaySentence,
        activeKey: request?.key || null,
      }}
    >
      {children}
      <WordIndexCard
        request={request}
        onClose={hideWordCard}
        onPin={pinCurrentCard}
        onWritingChange={handleWritingChange}
        onHoverEnter={clearTimers}
        onHoverLeave={() => {
          const cur = reqRef.current;
          if (cur && !cur.pinned && !writingRef.current) {
            if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
            closeTimer.current = window.setTimeout(() => hideWordCard(), 240);
          }
        }}
      />
    </WordCardContext.Provider>
  );
};

export function useWordCard() {
  const ctx = useContext(WordCardContext);
  if (!ctx) throw new Error('useWordCard must be used inside WordCardProvider');
  return ctx;
}
