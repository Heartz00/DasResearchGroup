'use client';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

/*
 * A thin bar at the top of the window that appears the moment a link or a
 * search form is used, so every click is acknowledged even while the next
 * screen is still loading. It finishes when the new address is shown.
 */
export default function NavigationProgress() {
  const here = `${usePathname()}?${useSearchParams().toString()}`;
  // The address the click happened on; the bar ends once the address changes.
  const [from, setFrom] = useState<string | null>(null);
  const active = from === here;
  const latest = useRef(here);
  useEffect(() => {
    latest.current = here;
  }, [here]);

  useEffect(() => {
    if (!active) return;
    const stop = window.setTimeout(() => setFrom(null), 15000);
    return () => window.clearTimeout(stop);
  }, [active]);

  useEffect(() => {
    const current = () => latest.current;
    const isNewPage = (url: URL) =>
      url.origin === location.origin &&
      (url.pathname !== location.pathname || url.search !== location.search);
    const click = (event: MouseEvent) => {
      if (
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        !(event.target instanceof Element)
      )
        return;
      const link = event.target.closest('a[href]');
      if (
        !(link instanceof HTMLAnchorElement) ||
        (link.target && link.target !== '_self') ||
        link.hasAttribute('download')
      )
        return;
      if (isNewPage(new URL(link.href, location.href))) setFrom(current());
    };
    const submit = (event: SubmitEvent) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement) || form.method !== 'get') return;
      const url = new URL(form.action, location.href);
      url.search = new URLSearchParams(
        new FormData(form) as unknown as Record<string, string>,
      ).toString();
      if (isNewPage(url)) setFrom(current());
    };
    document.addEventListener('click', click);
    document.addEventListener('submit', submit);
    return () => {
      document.removeEventListener('click', click);
      document.removeEventListener('submit', submit);
    };
  }, []);

  return (
    <div
      className={`navigation-progress ${active ? 'is-active' : ''}`}
      aria-hidden="true"
    />
  );
}
